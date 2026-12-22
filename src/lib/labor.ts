import { addDays, minutesFromTime, scheduledPaidHours, startOfWeek, timeFromMinutes } from "./dates";
import type { CoverageGap, Department, Employee, OvertimeRisk, Shift, Timesheet } from "./types";

export const RESTAURANT_COVERAGE_RULES = [
  { department: "Front of House", start: "11:00", end: "21:00", min: 2 },
  { department: "Kitchen", start: "11:00", end: "21:00", min: 2 },
  { department: "Bar", start: "16:00", end: "22:00", min: 1 },
  { department: "Management", start: "10:00", end: "16:00", min: 1 },
] as const;

export type CoverageRule = { department: string; start: string; end: string; min: number };

export function coverageRulesFor(industry: string, departments: Department[]): CoverageRule[] {
  const names = new Set(departments.map((department) => department.name));
  if (industry === "restaurant") {
    return RESTAURANT_COVERAGE_RULES.filter((rule) => names.has(rule.department));
  }
  return departments.map((department) => ({
    department: department.name,
    start: "09:00",
    end: "17:00",
    min: 1,
  }));
}

export const OVERTIME_AFTER = 40;
export const OVERTIME_MULTIPLIER = 1.5;

export function findCoverageGaps(shifts: Shift[], days: string[], rules: CoverageRule[] = []): CoverageGap[] {
  const gaps: CoverageGap[] = [];
  for (const date of days) {
    for (const rule of rules) {
      const dayShifts = shifts.filter(
        (shift) => shift.date === date && shift.departmentName === rule.department,
      );
      let open: { start: number; scheduled: number } | null = null;
      for (let slot = minutesFromTime(rule.start); slot < minutesFromTime(rule.end); slot += 30) {
        const scheduled = dayShifts.filter(
          (shift) => minutesFromTime(shift.startTime) <= slot && minutesFromTime(shift.endTime) > slot,
        ).length;
        const short = scheduled < rule.min;
        if (short && !open) open = { start: slot, scheduled };
        if (short && open) open.scheduled = Math.min(open.scheduled, scheduled);
        if ((!short || slot + 30 >= minutesFromTime(rule.end)) && open) {
          const end = short && slot + 30 >= minutesFromTime(rule.end) ? slot + 30 : slot;
          gaps.push({
            date,
            department: rule.department,
            startTime: timeFromMinutes(open.start),
            endTime: timeFromMinutes(end),
            scheduled: open.scheduled,
            required: rule.min,
          });
          open = null;
        }
      }
    }
  }
  return gaps;
}

export function scheduledHoursByEmployee(shifts: Shift[]): Map<number, number> {
  const hours = new Map<number, number>();
  for (const shift of shifts) {
    hours.set(
      shift.employeeId,
      (hours.get(shift.employeeId) ?? 0) + scheduledPaidHours(shift.startTime, shift.endTime),
    );
  }
  return hours;
}

export function overtimeFromHours(
  employees: Employee[],
  hours: Map<number, number>,
  kind: "scheduled" | "actual",
): OvertimeRisk[] {
  return employees
    .filter((employee) => (hours.get(employee.id) ?? 0) > OVERTIME_AFTER)
    .map((employee) => ({
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      departmentName: employee.departmentName,
      hours: roundHours(hours.get(employee.id) ?? 0),
      kind,
    }))
    .sort((a, b) => b.hours - a.hours);
}

export function laborCostForWeek(
  entries: { employeeId: number; hours: number; payRate: number }[],
): number {
  const byEmployee = new Map<number, { hours: number; payRate: number }>();
  for (const entry of entries) {
    const current = byEmployee.get(entry.employeeId) ?? { hours: 0, payRate: entry.payRate };
    current.hours += entry.hours;
    current.payRate = entry.payRate;
    byEmployee.set(entry.employeeId, current);
  }
  let cost = 0;
  for (const entry of byEmployee.values()) {
    const regular = Math.min(entry.hours, OVERTIME_AFTER);
    const overtime = Math.max(0, entry.hours - OVERTIME_AFTER);
    cost += regular * entry.payRate + overtime * entry.payRate * OVERTIME_MULTIPLIER;
  }
  return cost;
}

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function weeksInRange(start: string, end: string): string[] {
  const weeks: string[] = [];
  let cursor = startOfWeek(start);
  while (cursor <= end) {
    weeks.push(cursor);
    cursor = addDays(cursor, 7);
  }
  return weeks;
}

export function actualHoursByEmployee(timesheets: Timesheet[]): Map<number, number> {
  const hours = new Map<number, number>();
  for (const row of timesheets) {
    hours.set(row.employeeId, (hours.get(row.employeeId) ?? 0) + row.paidHours);
  }
  return hours;
}
