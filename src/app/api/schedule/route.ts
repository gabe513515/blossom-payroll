import { hideEmployeePay, requireCompany, runsPayroll, seesTeam, viewerJson } from "@/lib/access";
import { businessToday, isIsoDate, startOfWeek, weekDays } from "@/lib/dates";
import { coverageRulesFor, findCoverageGaps, overtimeFromHours, roundHours, scheduledHoursByEmployee } from "@/lib/labor";
import { sql } from "@/lib/db";
import { listCompanyScheduleAlerts } from "@/lib/employee-alerts";
import { getCompanyProfile, listDepartments, listEmployees, listShifts } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const weekParam = url.searchParams.get("week") ?? businessToday();
    if (!isIsoDate(weekParam)) throw new HttpError(400, "Week must be a date.");
    const weekStart = startOfWeek(weekParam);
    const days = weekDays(weekStart);
    const weekEnd = days[6];
    const [company, departments, employees, shifts, timeOff] = await Promise.all([
      getCompanyProfile(viewer.companyId),
      listDepartments(viewer.companyId),
      listEmployees(viewer.companyId),
      listShifts(viewer.companyId, weekStart, weekEnd),
      sql<{ employee_id: number; starts_on: string; ends_on: string; status: string }>(
        `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on, status
         from pto_requests
         where company_id = $1 and status = 'approved' and starts_on <= $3 and ends_on >= $2`,
        [viewer.companyId, weekStart, weekEnd],
      ),
    ]);
    const hours = scheduledHoursByEmployee(shifts);
    const teamRequested = url.searchParams.get("view") === "team";
    const team = seesTeam(viewer.role) || teamRequested;
    const payroll = runsPayroll(viewer.role);
    const visibleEmployees = team ? employees : employees.filter((employee) => employee.id === viewer.employeeId);
    const visibleShifts = team ? shifts : shifts.filter((shift) => shift.employeeId === viewer.employeeId);
    const staff = visibleEmployees
      .filter((employee) => employee.status !== "inactive" && employee.status !== "terminated")
      .map((employee) => {
        const row = {
          ...(payroll ? employee : hideEmployeePay(employee)),
          scheduledHours: roundHours(hours.get(employee.id) ?? 0),
          shifts: visibleShifts.filter((shift) => shift.employeeId === employee.id),
        };
        return row;
      });

    return viewerJson({
      weekStart,
      weekEnd,
      days,
      departments,
      employees: staff,
      shifts: visibleShifts,
      gaps: seesTeam(viewer.role)
        ? findCoverageGaps(
            shifts.filter((shift) => shift.status !== "absent" && shift.status !== "cancelled"),
            days,
            coverageRulesFor(company.industry, departments),
          )
        : [],
      overtimeRisks: payroll ? overtimeFromHours(employees, hours, "scheduled") : [],
      coverageRules: seesTeam(viewer.role) ? coverageRulesFor(company.industry, departments) : [],
      scheduleChangeInbox: seesTeam(viewer.role) ? await listCompanyScheduleAlerts(viewer.companyId).catch(() => ({ unreadCount: 0, alerts: [] })) : { unreadCount: 0, alerts: [] },
      timeOff: timeOff
        .filter((row) => team || row.employee_id === viewer.employeeId)
        .map((row) => ({
          employeeId: Number(row.employee_id),
          startsOn: String(row.starts_on).slice(0, 10),
          endsOn: String(row.ends_on).slice(0, 10),
        })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
