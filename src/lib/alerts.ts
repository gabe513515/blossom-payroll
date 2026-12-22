import { businessToday, startOfWeek } from "./dates";
import { sql } from "./db";
import { getTimekeepingConfig } from "./timekeeping";
import { listTimesheets } from "./queries";

export type ComplianceAlert = {
  id: string;
  kind: "missed_clock_out" | "overtime" | "missed_meal" | "geofence";
  title: string;
  detail: string;
  href: string;
  timesheetId?: number;
  employeeId: number;
  employeeName: string;
};

function hoursSince(iso: string): number {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 0;
  return (Date.now() - then) / 3_600_000;
}

export async function listComplianceAlerts(companyId: number, employeeId: number | null = null): Promise<ComplianceAlert[]> {
  const config = await getTimekeepingConfig(companyId);
  const today = businessToday(config.timezone);
  const weekStart = startOfWeek(today);
  const thresholdRows = await sql<{ missed_clock_out_hours: string | number }>(
    "select missed_clock_out_hours from companies where id = $1",
    [companyId],
  );
  const missedAfter = Number(thresholdRows[0]?.missed_clock_out_hours ?? 12) || 12;
  const timesheets = await listTimesheets(companyId, weekStart, today);
  const scoped = employeeId == null ? timesheets : timesheets.filter((row) => row.employeeId === employeeId);
  const alerts: ComplianceAlert[] = [];

  const openRows = await sql<{
    id: number;
    employee_id: number;
    employee_name: string;
    work_date: string;
    clock_in: string;
    created_at: string;
  }>(
    `select t.id, t.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            t.work_date::text as work_date, t.clock_in::text as clock_in, t.created_at::text as created_at
     from timesheets t
     join employees e on e.id = t.employee_id
     where e.company_id = $1
       and (t.clock_out is null or t.clock_out = '')
       and ($2::int is null or t.employee_id = $2)`,
    [companyId, employeeId],
  );

  for (const row of openRows) {
    const stamp = `${String(row.work_date).slice(0, 10)}T${String(row.clock_in).slice(0, 8)}`;
    const age = hoursSince(stamp) || hoursSince(row.created_at);
    if (age >= missedAfter || String(row.work_date).slice(0, 10) < today) {
      alerts.push({
        id: `missed-${row.id}`,
        kind: "missed_clock_out",
        title: "Missed clock-out",
        detail: `${row.employee_name} is still clocked in from ${String(row.work_date).slice(0, 10)}.`,
        href: "/timesheets",
        timesheetId: row.id,
        employeeId: row.employee_id,
        employeeName: row.employee_name,
      });
    }
  }

  const hoursByEmployee = new Map<number, { name: string; hours: number }>();
  for (const row of scoped) {
    const current = hoursByEmployee.get(row.employeeId) ?? { name: row.employeeName, hours: 0 };
    current.hours += row.paidHours;
    hoursByEmployee.set(row.employeeId, current);
    if (row.geofenceFlagged) {
      alerts.push({
        id: `geo-${row.id}`,
        kind: "geofence",
        title: "Geofence flag",
        detail: `${row.employeeName} punched outside the worksite on ${row.workDate}.`,
        href: "/timesheets",
        timesheetId: row.id,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
      });
    }
    if (row.clockOut && row.paidHours >= config.mealRequiredAfterHours && row.breakMinutes < config.mealBreakMinutes) {
      alerts.push({
        id: `meal-${row.id}`,
        kind: "missed_meal",
        title: "Missed required meal",
        detail: `${row.employeeName} worked ${row.paidHours} hours on ${row.workDate} without the required meal break.`,
        href: "/timesheets",
        timesheetId: row.id,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
      });
    }
  }

  for (const [id, row] of hoursByEmployee) {
    if (row.hours >= 35) {
      alerts.push({
        id: `ot-${id}`,
        kind: "overtime",
        title: "Approaching overtime",
        detail: `${row.name} has ${Math.round(row.hours * 100) / 100} hours this week.`,
        href: "/timesheets",
        employeeId: id,
        employeeName: row.name,
      });
    }
  }

  return alerts;
}
