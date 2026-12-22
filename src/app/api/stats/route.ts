import { requireManager } from "@/lib/access";
import { maybeRunAutomaticPayroll } from "@/lib/auto-payroll";
import { businessToday, addDays, isIsoDate, payPeriodFor, startOfWeek, weekDays } from "@/lib/dates";
import {
  actualHoursByEmployee,
  coverageRulesFor,
  findCoverageGaps,
  laborCostForWeek,
  overtimeFromHours,
  roundHours,
  roundMoney,
  scheduledHoursByEmployee,
  weeksInRange,
} from "@/lib/labor";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, listDepartments, listEmployees, listShifts, listTimesheets } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await maybeRunAutomaticPayroll(manager.companyId, { sub: manager.sub, email: manager.email }).catch(() => null);
    const url = new URL(request.url);
    const range = url.searchParams.get("range") ?? "period";
    const anchor = url.searchParams.get("date") ?? businessToday();
    if (!isIsoDate(anchor)) throw new HttpError(400, "Date is invalid.");

    const company = await getCompanyProfile(manager.companyId);
    let start: string;
    let end: string;
    if (range === "week") {
      start = startOfWeek(anchor);
      end = addDays(start, 6);
    } else if (range === "period") {
      ({ start, end } = payPeriodFor(anchor, asPayFrequency(company.pay_schedule)));
    } else {
      throw new HttpError(400, "Range must be week or period.");
    }

    const [departments, employees, shifts, timesheets] = await Promise.all([
      listDepartments(manager.companyId),
      listEmployees(manager.companyId),
      listShifts(manager.companyId, start, end),
      listTimesheets(manager.companyId, start, end),
    ]);

    const weeks = weeksInRange(start, end);
    let scheduledCost = 0;
    let actualCost = 0;
    let scheduledHours = 0;
    let actualHours = 0;
    let overtimeHours = 0;
    const overtimeAlerts = [];

    for (const weekStart of weeks) {
      const weekEnd = addDays(weekStart, 6);
      const weekShifts = shifts.filter((shift) => shift.date >= weekStart && shift.date <= weekEnd);
      const weekSheets = timesheets.filter((row) => row.workDate >= weekStart && row.workDate <= weekEnd);
      const scheduled = scheduledHoursByEmployee(weekShifts);
      const actual = actualHoursByEmployee(weekSheets);
      for (const hours of actual.values()) {
        overtimeHours += Math.max(0, hours - 40);
      }
      overtimeAlerts.push(...overtimeFromHours(employees, actual, "actual"));
      for (const hours of scheduled.values()) scheduledHours += hours;
      for (const hours of actual.values()) actualHours += hours;

      const rateOf = (employeeId: number) =>
        employees.find((employee) => employee.id === employeeId)?.payRate ?? 0;
      scheduledCost += laborCostForWeek(
        [...scheduled.entries()].map(([employeeId, hours]) => ({
          employeeId,
          hours,
          payRate: rateOf(employeeId),
        })),
      );
      actualCost += laborCostForWeek(
        [...actual.entries()].map(([employeeId, hours]) => ({
          employeeId,
          hours,
          payRate: rateOf(employeeId),
        })),
      );
    }

    const days = [];
    for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
      const dayShifts = shifts.filter((shift) => shift.date === cursor);
      const daySheets = timesheets.filter((row) => row.workDate === cursor);
      days.push({
        date: cursor,
        scheduledHours: roundHours(
          dayShifts.reduce((sum, shift) => sum + (scheduledHoursByEmployee([shift]).get(shift.employeeId) ?? 0), 0),
        ),
        actualHours: roundHours(daySheets.reduce((sum, row) => sum + row.paidHours, 0)),
      });
    }

    const byDepartment = new Map<string, { department: string; scheduledHours: number; actualHours: number; actualCost: number }>();
    for (const shift of shifts) {
      const row = byDepartment.get(shift.departmentName) ?? {
        department: shift.departmentName,
        scheduledHours: 0,
        actualHours: 0,
        actualCost: 0,
      };
      row.scheduledHours += scheduledHoursByEmployee([shift]).get(shift.employeeId) ?? 0;
      byDepartment.set(shift.departmentName, row);
    }
    for (const sheet of timesheets) {
      const row = byDepartment.get(sheet.departmentName) ?? {
        department: sheet.departmentName,
        scheduledHours: 0,
        actualHours: 0,
        actualCost: 0,
      };
      row.actualHours += sheet.paidHours;
      row.actualCost += sheet.laborCost;
      byDepartment.set(sheet.departmentName, row);
    }

    const byRole = new Map<string, { role: string; actualHours: number; actualCost: number }>();
    for (const sheet of timesheets) {
      const row = byRole.get(sheet.role) ?? { role: sheet.role, actualHours: 0, actualCost: 0 };
      row.actualHours += sheet.paidHours;
      row.actualCost += sheet.laborCost;
      byRole.set(sheet.role, row);
    }

    const currentWeekStart = startOfWeek(businessToday());
    const currentWeekShifts = shifts.filter(
      (shift) => shift.date >= currentWeekStart && shift.date <= addDays(currentWeekStart, 6),
    );
    const weekForGaps = currentWeekShifts.length > 0 ? currentWeekShifts : shifts;
    const gapDays = weekDays(startOfWeek(weekForGaps[0]?.date ?? start));

    return Response.json({
      start,
      end,
      range,
      totals: {
        scheduledHours: roundHours(scheduledHours),
        actualHours: roundHours(actualHours),
        overtimeHours: roundHours(overtimeHours),
        scheduledCost: roundMoney(scheduledCost),
        actualCost: roundMoney(actualCost),
        pendingTimesheets: timesheets.filter((row) => row.status === "pending").length,
        flaggedTimesheets: timesheets.filter((row) => row.status === "flagged").length,
      },
      days,
      byDepartment: [...byDepartment.values()].map((row) => ({
        ...row,
        scheduledHours: roundHours(row.scheduledHours),
        actualHours: roundHours(row.actualHours),
        actualCost: roundMoney(row.actualCost),
      })),
      byRole: [...byRole.values()]
        .map((row) => ({
          ...row,
          actualHours: roundHours(row.actualHours),
          actualCost: roundMoney(row.actualCost),
        }))
        .sort((a, b) => b.actualCost - a.actualCost),
      overtimeAlerts,
      scheduledOvertime: overtimeFromHours(
        employees,
        scheduledHoursByEmployee(shifts.filter((shift) => shift.date >= startOfWeek(anchor) && shift.date <= addDays(startOfWeek(anchor), 6))),
        "scheduled",
      ),
      gaps: findCoverageGaps(weekForGaps, gapDays, coverageRulesFor(company.industry, departments)).slice(0, 8),
    });
  } catch (error) {
    return jsonError(error);
  }
}
