import type { CompanyViewer } from "./access";
import { addDays, businessToday, payPeriodFor, scheduledPaidHours } from "./dates";
import { coverageRulesFor, findCoverageGaps, roundHours } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import { getCompanyProfile, listDepartments, listShifts, listTimesheets } from "./queries";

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
  const [timesheets, shifts, departments] = await Promise.all([
    listTimesheets(viewer.companyId, periodStart, periodEnd),
    listShifts(viewer.companyId, periodStart, periodEnd),
    listDepartments(viewer.companyId),
  ]);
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
    })),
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
