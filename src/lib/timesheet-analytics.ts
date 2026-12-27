import { laborProfileFor, mealPenaltyHours } from "./state-labor";
import { splitStateOvertimeHours } from "./payroll";
import type { Timesheet } from "./types";

export type TimesheetAnalytics = {
  employeeId: number;
  regularHours: number;
  overtimeHours: number;
  doubleTimeHours: number;
  mealPenalties: number;
  seventhDay: boolean;
};

export function analyzeTimesheets(timesheets: Timesheet[], state: string): TimesheetAnalytics[] {
  const profile = laborProfileFor(state);
  const byEmployee = new Map<number, Timesheet[]>();
  for (const row of timesheets) {
    const list = byEmployee.get(row.employeeId) ?? [];
    list.push(row);
    byEmployee.set(row.employeeId, list);
  }
  const result: TimesheetAnalytics[] = [];
  for (const [employeeId, rows] of byEmployee) {
    const days = rows.map((row) => ({ date: row.workDate, hours: row.paidHours }));
    const split = splitStateOvertimeHours(days, [], {
      weeklyHours: 40,
      dailyHours: profile.dailyOtHours,
      dailyDoubleHours: profile.dailyDtHours,
      seventhDayOt: profile.seventhDayOt,
    });
    const mealPenalties = rows.reduce(
      (sum, row) => sum + mealPenaltyHours(row.paidHours, row.breakMinutes > 0, state),
      0,
    );
    result.push({
      employeeId,
      regularHours: split.regularHours,
      overtimeHours: split.overtimeHours,
      doubleTimeHours: split.doubleTimeHours,
      mealPenalties,
      seventhDay: profile.seventhDayOt,
    });
  }
  return result;
}
