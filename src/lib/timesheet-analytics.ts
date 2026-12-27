import type { CompanyViewer } from "./access";
import { addDays, businessToday, isIsoDate, minutesFromTime, payPeriodFor } from "./dates";
import { actualHoursByEmployee, roundHours, scheduledHoursByEmployee } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import { splitOvertimeHours } from "./payroll";
import { getCompanyProfile, listDepartments, listEmployees, listShifts, listTimesheets } from "./queries";
import { getTimekeepingConfig } from "./timekeeping";
import type { Employee, Shift, Timesheet } from "./types";
import { sql } from "./db";
import { HttpError } from "./validate";

const LATE_GRACE_MINUTES = 5;

export type AnalyticsGroupBy = "employee" | "department" | "role";

export type AnalyticsFilters = {
  start?: string;
  end?: string;
  departmentId?: number | null;
  role?: string;
  worksiteId?: number | null;
  groupBy?: AnalyticsGroupBy;
};

type Totals = {
  scheduledHours: number;
  actualHours: number;
  utilizationRate: number;
  overtimeHours: number;
  approvedHours: number;
  pendingHours: number;
  attendanceCompliance: number;
  doubleTimeHours: number;
  payableHours: number;
};

function daysBetween(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

function utilization(actual: number, scheduled: number): number {
  if (scheduled <= 0) return actual > 0 ? 100 : 0;
  return Math.round((actual / scheduled) * 10000) / 100;
}

function overtimeForEmployee(timesheets: Timesheet[], weeklyHours: number, dailyHours: number | null): number {
  const dayHours = new Map<string, number>();
  for (const row of timesheets) {
    dayHours.set(row.workDate, (dayHours.get(row.workDate) ?? 0) + row.paidHours);
  }
  return splitOvertimeHours(
    [...dayHours.entries()].map(([date, hours]) => ({ date, hours })),
    [],
    { weeklyHours, dailyHours },
  ).overtimeHours;
}

function attendanceFor(
  shifts: Shift[],
  timesheets: Timesheet[],
  today: string,
): { compliant: number; late: number; absent: number; rate: number } {
  let compliant = 0;
  let late = 0;
  let absent = 0;
  for (const shift of shifts) {
    if (shift.date > today) continue;
    const sheet =
      timesheets.find((row) => row.shiftId === shift.id) ??
      timesheets.find((row) => row.employeeId === shift.employeeId && row.workDate === shift.date);
    if (!sheet || sheet.missedPunch || !sheet.clockIn) {
      absent += 1;
      continue;
    }
    if (minutesFromTime(sheet.clockIn) > minutesFromTime(shift.startTime) + LATE_GRACE_MINUTES) late += 1;
    else compliant += 1;
  }
  const total = compliant + late + absent;
  return {
    compliant,
    late,
    absent,
    rate: total === 0 ? 100 : Math.round((compliant / total) * 10000) / 100,
  };
}

function filterEmployees(
  employees: Employee[],
  filters: { departmentId?: number | null; role?: string; worksiteId?: number | null },
): Employee[] {
  return employees.filter((employee) => {
    if (employee.status === "inactive" || employee.status === "terminated") return false;
    if (filters.departmentId && employee.departmentId !== filters.departmentId) return false;
    if (filters.role && employee.role !== filters.role) return false;
    if (filters.worksiteId && employee.worksiteId !== filters.worksiteId) return false;
    return true;
  });
}

async function periodTotals(
  companyId: number,
  start: string,
  end: string,
  employees: Employee[],
  weeklyHours: number,
  dailyHours: number | null,
  today: string,
): Promise<{
  totals: Totals;
  days: Array<{ date: string; scheduledHours: number; actualHours: number; overtimeHours: number; utilizationRate: number }>;
  attendance: { compliant: number; late: number; absent: number; rate: number };
  shifts: Shift[];
  timesheets: Timesheet[];
}> {
  const ids = new Set(employees.map((employee) => employee.id));
  const [shifts, timesheets] = await Promise.all([
    listShifts(companyId, start, end),
    listTimesheets(companyId, start, end),
  ]);
  const visibleShifts = shifts.filter((shift) => ids.has(shift.employeeId));
  const visibleSheets = timesheets.filter((row) => ids.has(row.employeeId));
  const scheduledHours = [...scheduledHoursByEmployee(visibleShifts).values()].reduce((sum, hours) => sum + hours, 0);
  const actualHours = [...actualHoursByEmployee(visibleSheets).values()].reduce((sum, hours) => sum + hours, 0);
  let overtimeHours = 0;
  for (const employee of employees) {
    overtimeHours += overtimeForEmployee(
      visibleSheets.filter((row) => row.employeeId === employee.id),
      weeklyHours,
      dailyHours,
    );
  }
  const approvedHours = visibleSheets.filter((row) => row.status === "approved").reduce((sum, row) => sum + row.paidHours, 0);
  const pendingHours = visibleSheets
    .filter((row) => row.status === "pending" || row.status === "flagged")
    .reduce((sum, row) => sum + row.paidHours, 0);
  const attendance = attendanceFor(visibleShifts, visibleSheets, today);
  const days: Array<{ date: string; scheduledHours: number; actualHours: number; overtimeHours: number; utilizationRate: number }> = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
    const dayShifts = visibleShifts.filter((shift) => shift.date === cursor);
    const daySheets = visibleSheets.filter((row) => row.workDate === cursor);
    const dayScheduled = [...scheduledHoursByEmployee(dayShifts).values()].reduce((sum, hours) => sum + hours, 0);
    const dayActual = daySheets.reduce((sum, row) => sum + row.paidHours, 0);
    let dayOt = 0;
    for (const employee of employees) {
      dayOt += overtimeForEmployee(
        visibleSheets.filter((row) => row.employeeId === employee.id && row.workDate <= cursor),
        weeklyHours,
        dailyHours,
      );
    }
    days.push({
      date: cursor,
      scheduledHours: roundHours(dayScheduled),
      actualHours: roundHours(dayActual),
      overtimeHours: roundHours(dayOt),
      utilizationRate: utilization(dayActual, dayScheduled),
    });
  }
  // Daily overtime trend should be that day's contribution, not a running total.
  const overtimeByDay = days.map((day, index) => ({
    ...day,
    overtimeHours: roundHours(Math.max(0, day.overtimeHours - (index === 0 ? 0 : days[index - 1].overtimeHours))),
  }));

  return {
    totals: {
      scheduledHours: roundHours(scheduledHours),
      actualHours: roundHours(actualHours),
      utilizationRate: utilization(actualHours, scheduledHours),
      overtimeHours: roundHours(overtimeHours),
      approvedHours: roundHours(approvedHours),
      pendingHours: roundHours(pendingHours),
      attendanceCompliance: attendance.rate,
      doubleTimeHours: 0,
      payableHours: roundHours(approvedHours),
    },
    days: overtimeByDay,
    attendance,
    shifts: visibleShifts,
    timesheets: visibleSheets,
  };
}

function delta(current: number, previous: number): { previous: number; change: number; changePercent: number | null } {
  const change = Math.round((current - previous) * 100) / 100;
  return {
    previous,
    change,
    changePercent: previous === 0 ? null : Math.round((change / previous) * 10000) / 100,
  };
}

export async function loadTimesheetAnalytics(viewer: CompanyViewer, filters: AnalyticsFilters) {
  const company = await getCompanyProfile(viewer.companyId);
  const config = await getTimekeepingConfig(viewer.companyId);
  const fallback = payPeriodFor(businessToday(company.timezone), asPayFrequency(company.pay_schedule));
  const start = filters.start && isIsoDate(filters.start) ? filters.start : fallback.start;
  const end = filters.end && isIsoDate(filters.end) ? filters.end : fallback.end;
  if (end < start) throw new HttpError(400, "Date range is invalid.");

  const [employees, departments, worksites] = await Promise.all([
    listEmployees(viewer.companyId),
    listDepartments(viewer.companyId),
    sql<{ id: number; name: string }>("select id, name from company_worksites where company_id = $1 order by is_primary desc, name", [
      viewer.companyId,
    ]),
  ]);
  const visibleEmployees = filterEmployees(employees, filters);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: company.timezone || "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const current = await periodTotals(
    viewer.companyId,
    start,
    end,
    visibleEmployees,
    config.overtimeWeeklyHours,
    config.overtimeDailyHours,
    today,
  );
  const span = daysBetween(start, end);
  const previousEnd = addDays(start, -1);
  const previousStart = addDays(previousEnd, -(span - 1));
  const previous = await periodTotals(
    viewer.companyId,
    previousStart,
    previousEnd,
    visibleEmployees,
    config.overtimeWeeklyHours,
    config.overtimeDailyHours,
    today,
  );

  const groupBy = filters.groupBy ?? "employee";
  const rows = [];
  if (groupBy === "employee") {
    for (const employee of visibleEmployees) {
      const sheets = current.timesheets.filter((row) => row.employeeId === employee.id);
      const shifts = current.shifts.filter((shift) => shift.employeeId === employee.id);
      const scheduledHours = scheduledHoursByEmployee(shifts).get(employee.id) ?? 0;
      const actualHours = actualHoursByEmployee(sheets).get(employee.id) ?? 0;
      const approvedHours = sheets.filter((row) => row.status === "approved").reduce((sum, row) => sum + row.paidHours, 0);
      const attendance = attendanceFor(shifts, sheets, today);
      rows.push({
        id: employee.id,
        employeeId: employee.id,
        name: `${employee.firstName} ${employee.lastName}`,
        role: employee.role,
        departmentName: employee.departmentName,
        scheduledHours: roundHours(scheduledHours),
        actualHours: roundHours(actualHours),
        utilizationRate: utilization(actualHours, scheduledHours),
        overtimeHours: overtimeForEmployee(sheets, config.overtimeWeeklyHours, config.overtimeDailyHours),
        approvedHours: roundHours(approvedHours),
        attendanceCompliance: attendance.rate,
      });
    }
  } else {
    const keys = new Map<string, Employee[]>();
    for (const employee of visibleEmployees) {
      const key = groupBy === "department" ? employee.departmentName : employee.role;
      keys.set(key, [...(keys.get(key) ?? []), employee]);
    }
    for (const [name, group] of keys) {
      const ids = new Set(group.map((employee) => employee.id));
      const sheets = current.timesheets.filter((row) => ids.has(row.employeeId));
      const shifts = current.shifts.filter((shift) => ids.has(shift.employeeId));
      const scheduledHours = [...scheduledHoursByEmployee(shifts).values()].reduce((sum, hours) => sum + hours, 0);
      const actualHours = [...actualHoursByEmployee(sheets).values()].reduce((sum, hours) => sum + hours, 0);
      const approvedHours = sheets.filter((row) => row.status === "approved").reduce((sum, row) => sum + row.paidHours, 0);
      let overtimeHours = 0;
      for (const employee of group) {
        overtimeHours += overtimeForEmployee(
          sheets.filter((row) => row.employeeId === employee.id),
          config.overtimeWeeklyHours,
          config.overtimeDailyHours,
        );
      }
      const attendance = attendanceFor(shifts, sheets, today);
      rows.push({
        id: name,
        employeeId: null,
        name,
        role: groupBy === "role" ? name : "",
        departmentName: groupBy === "department" ? name : "",
        scheduledHours: roundHours(scheduledHours),
        actualHours: roundHours(actualHours),
        utilizationRate: utilization(actualHours, scheduledHours),
        overtimeHours: roundHours(overtimeHours),
        approvedHours: roundHours(approvedHours),
        attendanceCompliance: attendance.rate,
      });
    }
  }

  return {
    start,
    end,
    previousStart,
    previousEnd,
    groupBy,
    departments: departments.map((department) => ({ id: department.id, name: department.name })),
    roles: [...new Set(employees.map((employee) => employee.role))].sort(),
    worksites,
    totals: current.totals,
    previousTotals: previous.totals,
    deltas: {
      scheduledHours: delta(current.totals.scheduledHours, previous.totals.scheduledHours),
      actualHours: delta(current.totals.actualHours, previous.totals.actualHours),
      utilizationRate: delta(current.totals.utilizationRate, previous.totals.utilizationRate),
      overtimeHours: delta(current.totals.overtimeHours, previous.totals.overtimeHours),
      approvedHours: delta(current.totals.approvedHours, previous.totals.approvedHours),
      attendanceCompliance: delta(current.totals.attendanceCompliance, previous.totals.attendanceCompliance),
    },
    days: current.days,
    attendance: current.attendance,
    hoursByStatus: {
      approved: current.totals.approvedHours,
      pending: current.totals.pendingHours,
    },
    payrollReady: {
      approvedHours: current.totals.approvedHours,
      overtimeHours: current.totals.overtimeHours,
      doubleTimeHours: current.totals.doubleTimeHours,
      payableHours: current.totals.payableHours,
      doubleTimeApplies: false,
    },
    rows: rows.sort((a, b) => b.actualHours - a.actualHours),
  };
}
