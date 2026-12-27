import type { CompanyViewer } from "./access";
import { latestClockDenials } from "./clock-timesheet-review";
import { attestationMap, listPunchEditAudit } from "./compliance";
import { addDays, businessToday, minutesFromTime, payPeriodFor, scheduledPaidHours } from "./dates";
import { sql } from "./db";
import { coverageRulesFor, findCoverageGaps, roundHours } from "./labor";
import { splitOvertimeHours } from "./payroll";
import { asPayFrequency } from "./pay-schedule";
import { getCompanyProfile, listDepartments, listEmployees, listShifts, listTimesheets } from "./queries";

function periodDays(start: string, end: string): string[] {
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

export async function loadTimesheetManager(viewer: CompanyViewer, start?: string, end?: string) {
  const company = await getCompanyProfile(viewer.companyId);
  const frequency = asPayFrequency(company.pay_schedule);
  const today = businessToday(company.timezone);
  const fallback = payPeriodFor(today, frequency);
  const periodStart = start && start !== "" ? start : fallback.start;
  const periodEnd = end && end !== "" ? end : fallback.end;
  const days = periodDays(periodStart, periodEnd);
  const [timesheets, shifts, departments, employees, authRows, punches, ptoRows, flags, edits, punchAudit, attestations, denials] = await Promise.all([
    listTimesheets(viewer.companyId, periodStart, periodEnd),
    listShifts(viewer.companyId, periodStart, periodEnd),
    listDepartments(viewer.companyId),
    listEmployees(viewer.companyId),
    sql<{ id: number; authorization_status: string }>(
      `select t.id, coalesce(t.authorization_status, 'pending') as authorization_status
       from timesheets t
       join employees e on e.id = t.employee_id
       where e.company_id = $1 and t.work_date between $2 and $3`,
      [viewer.companyId, periodStart, periodEnd],
    ),
    sql<{ employee_id: number; work_date: string; punch_type: string; punched_at: string }>(
      `select employee_id, work_date::text as work_date, punch_type, punched_at::text as punched_at
       from time_punches
       where company_id = $1 and work_date between $2 and $3
       order by punched_at, id`,
      [viewer.companyId, periodStart, periodEnd],
    ),
    sql<{ employee_id: number; starts_on: string; ends_on: string; hours: string | number }>(
      `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on, hours
       from pto_requests
       where company_id = $1 and status = 'approved' and starts_on <= $3 and ends_on >= $2`,
      [viewer.companyId, periodStart, periodEnd],
    ),
    sql<{ employee_id: number; work_date: string; absent: boolean | number; comment: string }>(
      `select employee_id, work_date::text as work_date, absent, comment
       from timesheet_day_flags
       where company_id = $1 and work_date between $2 and $3`,
      [viewer.companyId, periodStart, periodEnd],
    ),
    sql<{
      id: number;
      timesheet_id: number;
      actor_email: string;
      reason: string;
      old_values: string;
      new_values: string;
      created_at: string;
    }>(
      `select c.id, c.timesheet_id, c.actor_email, c.reason, c.old_values, c.new_values, c.created_at::text as created_at
       from timesheet_corrections c
       join timesheets t on t.id = c.timesheet_id
       join employees e on e.id = t.employee_id
       where e.company_id = $1 and t.work_date between $2 and $3
       order by c.id desc`,
      [viewer.companyId, periodStart, periodEnd],
    ),
    listPunchEditAudit(viewer.companyId),
    attestationMap(viewer.companyId, periodStart, periodEnd),
    latestClockDenials(viewer.companyId, periodStart, periodEnd),
  ]);
  const authById = new Map(authRows.map((row) => [Number(row.id), row.authorization_status || "pending"]));
  const rules = coverageRulesFor(company.industry, departments);
  const gaps = findCoverageGaps(shifts, days, rules);
  const coverage = days.map((date) => {
    const dayShifts = shifts.filter((shift) => shift.date === date);
    const scheduledHours = roundHours(
      dayShifts.reduce((sum, shift) => sum + scheduledPaidHours(shift.startTime, shift.endTime), 0),
    );
    const dayGaps = gaps.filter((gap) => gap.date === date);
    return {
      date,
      shiftCount: dayShifts.length,
      headcount: new Set(dayShifts.map((shift) => shift.employeeId)).size,
      scheduledHours,
      gapCount: dayGaps.length,
      shifts: dayShifts.map((shift) => ({
        id: shift.id,
        employeeName: shift.employeeName,
        departmentName: shift.departmentName,
        startTime: shift.startTime,
        endTime: shift.endTime,
        role: shift.role,
      })),
    };
  });
  const scheduledHours = roundHours(coverage.reduce((sum, day) => sum + day.scheduledHours, 0));
  const uncoveredSlots = gaps.length;
  return {
    start: periodStart,
    end: periodEnd,
    today,
    paySchedule: frequency,
    timesheets: timesheets.map((row) => ({
      id: row.id,
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      departmentName: row.departmentName,
      role: row.role,
      workDate: row.workDate,
      clockIn: row.clockIn,
      clockOut: row.clockOut,
      breakMinutes: row.breakMinutes,
      paidHours: row.paidHours,
      status: row.status,
      managerNote: row.managerNote,
      missedPunch: row.missedPunch,
      authorizationStatus: authById.get(row.id) ?? "pending",
    })),
    team: employees
      .filter((employee) => employee.status !== "inactive" && employee.status !== "terminated")
      .map((employee) => {
        const rows = timesheets.filter((row) => row.employeeId === employee.id);
        const dayHours = days.map((date) => ({
          date,
          hours: roundHours(rows.filter((row) => row.workDate === date).reduce((sum, row) => sum + row.paidHours, 0)),
        }));
        const split = splitOvertimeHours(dayHours, []);
        const mealHours = roundHours(rows.reduce((sum, row) => sum + row.breakMinutes, 0) / 60);
        const ptoHours = roundHours(
          ptoRows
            .filter((row) => Number(row.employee_id) === employee.id)
            .reduce((sum, row) => sum + Number(row.hours ?? 0), 0),
        );
        const exceptions = new Set<string>();
        for (const row of rows) {
          if (row.missedPunch || !row.clockOut) exceptions.add("Missed Punch");
          const shift = shifts.find((item) => item.employeeId === employee.id && item.date === row.workDate);
          if (!shift) exceptions.add("Unscheduled");
          else if (minutesFromTime(row.clockIn) > minutesFromTime(shift.startTime) + 5) exceptions.add("Late");
        }
        for (const shift of shifts.filter((item) => item.employeeId === employee.id)) {
          const worked = rows.some((row) => row.workDate === shift.date);
          const flaggedAbsent = flags.some(
            (flag) => Number(flag.employee_id) === employee.id && String(flag.work_date).slice(0, 10) === shift.date && Boolean(flag.absent),
          );
          if (!worked || flaggedAbsent) exceptions.add("Absent");
        }
        const denial = denials.get(employee.id);
        if (denial) exceptions.add("Employee Denied Timesheet");
        const statuses = rows.map((row) => authById.get(row.id) ?? "pending");
        const authorization = statuses.includes("locked")
          ? "Locked"
          : statuses.includes("rejected")
            ? "Rejected"
            : statuses.length > 0 && statuses.every((status) => status === "authorized")
              ? "Authorized"
              : "Pending";
        return {
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`.trim(),
          role: employee.role,
          departmentName: employee.departmentName,
          days: dayHours,
          codes: {
            reg: roundHours(split.regularHours),
            ot: roundHours(split.overtimeHours),
            meal: mealHours,
            pto: ptoHours,
          },
          exceptions: [...exceptions],
          denialReason: denials.get(employee.id)?.reason ?? "",
          denialAt: denials.get(employee.id)?.respondedAt ?? "",
          authorization,
          timesheetIds: rows.map((row) => row.id),
          punches: punches
            .filter((punch) => Number(punch.employee_id) === employee.id)
            .map((punch) => ({
              date: String(punch.work_date).slice(0, 10),
              type: punch.punch_type,
              at: punch.punched_at,
            })),
          workDetails: rows.flatMap((row) => {
            const details = [
              {
                timesheetId: row.id,
                date: row.workDate,
                start: row.clockIn,
                end: row.clockOut,
                timeCode: "WRK",
                hourType: "REG",
                department: row.departmentName,
                hours: row.paidHours,
              },
            ];
            if (row.breakMinutes > 0) {
              details.push({
                timesheetId: row.id,
                date: row.workDate,
                start: row.clockIn,
                end: row.clockOut,
                timeCode: "BRK",
                hourType: "UNPAID",
                department: row.departmentName,
                hours: roundHours(row.breakMinutes / 60),
              });
            }
            return details;
          }),
          attestation: attestations.get(employee.id) ?? null,
          edits: [
            ...punchAudit
              .filter((edit) => edit.employeeId === employee.id)
              .map((edit) => ({
                id: edit.id,
                timesheetId: edit.timesheetId ?? 0,
                actorEmail: edit.actorEmail,
                actorName: edit.actorName,
                reason: edit.editReason,
                createdAt: edit.createdAt,
                viaProxy: Boolean(edit.proxyActorName),
                proxyActorName: edit.proxyActorName,
                action: edit.action,
                originalValue: edit.originalValue,
                newValue: edit.newValue,
              })),
            ...edits
              .filter((edit) => rows.some((row) => row.id === Number(edit.timesheet_id)))
              .filter((edit) => !punchAudit.some((audit) => audit.timesheetId === Number(edit.timesheet_id) && audit.editReason === edit.reason))
              .map((edit) => ({
                id: Number(edit.id),
                timesheetId: Number(edit.timesheet_id),
                actorEmail: edit.actor_email,
                actorName: edit.actor_email,
                reason: edit.reason,
                createdAt: edit.created_at,
                viaProxy: /viaProxy/.test(edit.new_values),
                proxyActorName: "",
                action: "edit",
                originalValue: edit.old_values,
                newValue: edit.new_values,
              })),
          ],
          comments: flags
            .filter((flag) => Number(flag.employee_id) === employee.id && flag.comment)
            .map((flag) => ({ date: String(flag.work_date).slice(0, 10), comment: flag.comment, absent: Boolean(flag.absent) })),
        };
      }),
    coverage,
    gaps: gaps.slice(0, 24),
    totals: {
      scheduledHours,
      shiftCount: shifts.length,
      gapCount: uncoveredSlots,
      pendingTimesheets: timesheets.filter((row) => row.status === "pending").length,
      coveredDays: coverage.filter((day) => day.shiftCount > 0 && day.gapCount === 0).length,
      openDays: coverage.filter((day) => day.gapCount > 0 || day.shiftCount === 0).length,
    },
  };
}
