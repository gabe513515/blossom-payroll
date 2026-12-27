import { hoursBetween } from "./dates";
import { coverageRulesFor, findCoverageGaps, roundHours, type CoverageRule } from "./labor";
import { getFairSchedulingSettings } from "./fair-scheduling";
import { checkScheduleCompliance } from "./schedule-compliance";
import type { Department, Employee, Shift } from "./types";

export type ForecastRow = {
  date: string;
  department: string;
  dayPart: string;
  requiredHeadcount: number;
  requiredHours: number;
  scheduledHeadcount: number;
  scheduledHours: number;
  gapHours: number;
  status: "Under" | "Over" | "On Target";
};

export type ForecastWarning = {
  employeeId: number;
  employeeName: string;
  kind: "overtime" | "rest" | "availability";
  message: string;
};

function dayPart(start: string) {
  const hour = Number(start.slice(0, 2));
  if (hour < 11) return "Morning";
  if (hour < 16) return "Midday";
  return "Evening";
}

export function activeShifts(shifts: Shift[]) {
  return shifts.filter((shift) => shift.status !== "absent" && shift.status !== "cancelled");
}

export async function buildLaborForecast(input: {
  companyId: number;
  industry: string;
  days: string[];
  departments: Department[];
  employees: Employee[];
  shifts: Shift[];
  timeOff: Array<{ employeeId: number; startsOn: string; endsOn: string }>;
}) {
  const rules = coverageRulesFor(input.industry, input.departments);
  const shifts = activeShifts(input.shifts);
  const rows: ForecastRow[] = [];
  for (const date of input.days) {
    for (const rule of rules) {
      const requiredHours = roundHours(rule.min * hoursBetween(rule.start, rule.end));
      const dayShifts = shifts.filter((shift) => shift.date === date && shift.departmentName === rule.department);
      const scheduledHours = roundHours(dayShifts.reduce((sum, shift) => sum + hoursBetween(shift.startTime, shift.endTime), 0));
      const scheduledHeadcount = new Set(dayShifts.map((shift) => shift.employeeId)).size;
      const gapHours = roundHours(requiredHours - scheduledHours);
      rows.push({
        date,
        department: rule.department,
        dayPart: dayPart(rule.start),
        requiredHeadcount: rule.min,
        requiredHours,
        scheduledHeadcount,
        scheduledHours,
        gapHours,
        status: scheduledHeadcount < rule.min || gapHours > 0.5 ? "Under" : scheduledHeadcount > rule.min ? "Over" : "On Target",
      });
    }
  }

  const settings = await getFairSchedulingSettings(input.companyId);
  const warnings: ForecastWarning[] = [];
  for (const employee of input.employees.filter((row) => row.status === "active")) {
    const mine = shifts.filter((shift) => shift.employeeId === employee.id);
    const hours = mine.reduce((sum, shift) => sum + hoursBetween(shift.startTime, shift.endTime), 0);
    if (hours > settings.maxWeeklyHours) {
      warnings.push({
        employeeId: employee.id,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        kind: "overtime",
        message: `${Math.round(hours * 10) / 10} scheduled hours exceeds the ${settings.maxWeeklyHours}-hour weekly limit.`,
      });
    }
    for (const shift of mine) {
      const off = input.timeOff.some(
        (row) => row.employeeId === employee.id && row.startsOn <= shift.date && row.endsOn >= shift.date,
      );
      if (off) {
        warnings.push({
          employeeId: employee.id,
          employeeName: `${employee.firstName} ${employee.lastName}`,
          kind: "availability",
          message: `Scheduled on ${shift.date} during approved time off.`,
        });
      }
      const violations = await checkScheduleCompliance({
        companyId: input.companyId,
        employeeId: employee.id,
        date: shift.date,
        startTime: shift.startTime,
        endTime: shift.endTime,
        ignoreShiftId: shift.id,
      });
      const rest = violations.find((item) => item.code === "rest");
      if (rest) {
        warnings.push({
          employeeId: employee.id,
          employeeName: `${employee.firstName} ${employee.lastName}`,
          kind: "rest",
          message: rest.message,
        });
      }
    }
  }

  const gaps = findCoverageGaps(shifts, input.days, rules);
  return {
    rows,
    warnings: uniqueWarnings(warnings).slice(0, 24),
    gaps,
    overtimeRiskCount: warnings.filter((item) => item.kind === "overtime").length,
    coverageGapHours: roundHours(rows.reduce((sum, row) => sum + Math.max(0, row.gapHours), 0)),
  };
}

function uniqueWarnings(warnings: ForecastWarning[]) {
  const seen = new Set<string>();
  return warnings.filter((warning) => {
    const key = `${warning.employeeId}:${warning.kind}:${warning.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function requiredHoursForRule(rule: CoverageRule) {
  return roundHours(rule.min * hoursBetween(rule.start, rule.end));
}
