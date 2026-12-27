import { scheduledPaidHours } from "./dates";
import { sql } from "./db";
import { getFairSchedulingSettings } from "./fair-scheduling";
import { listShifts } from "./queries";
import type { Shift } from "./types";

export type ComplianceViolation = {
  code: "overlap" | "overtime" | "rest" | "availability" | "inactive";
  message: string;
};

function minutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

function overlaps(a: Shift, date: string, startTime: string, endTime: string) {
  if (a.date !== date || a.status === "absent" || a.status === "cancelled") return false;
  return minutes(a.startTime) < minutes(endTime) && minutes(startTime) < minutes(a.endTime);
}

function restHours(previous: Shift, nextDate: string, nextStart: string) {
  const prevEnd = new Date(`${previous.date}T${previous.endTime}:00`).getTime();
  const next = new Date(`${nextDate}T${nextStart}:00`).getTime();
  return (next - prevEnd) / 36e5;
}

export async function checkScheduleCompliance(input: {
  companyId: number;
  employeeId: number;
  date: string;
  startTime: string;
  endTime: string;
  ignoreShiftId?: number;
}): Promise<ComplianceViolation[]> {
  const settings = await getFairSchedulingSettings(input.companyId);
  const employee = (
    await sql<{ status: string }>("select status from employees where id = $1 and company_id = $2", [
      input.employeeId,
      input.companyId,
    ])
  )[0];
  const violations: ComplianceViolation[] = [];
  if (!employee || employee.status !== "active") {
    violations.push({ code: "inactive", message: "Only active employees can take this shift." });
    return violations;
  }

  const weekStart = input.date;
  const shifts = (await listShifts(input.companyId, addDaysSafe(input.date, -2), addDaysSafe(input.date, 8))).filter(
    (shift) => shift.employeeId === input.employeeId && shift.id !== input.ignoreShiftId && shift.status !== "cancelled",
  );

  if (shifts.some((shift) => overlaps(shift, input.date, input.startTime, input.endTime))) {
    violations.push({ code: "overlap", message: "This shift overlaps another scheduled shift." });
  }

  const timeOff = await sql<{ id: number }>(
    `select id from pto_requests
     where company_id = $1 and employee_id = $2 and status = 'approved' and starts_on <= $3 and ends_on >= $3
     limit 1`,
    [input.companyId, input.employeeId, input.date],
  );
  if (timeOff[0]) {
    violations.push({ code: "availability", message: "Approved time off covers this date." });
  }

  const weekShifts = shifts.filter((shift) => shift.date >= weekStartMonday(input.date) && shift.date <= weekEndSunday(input.date));
  const weeklyHours =
    weekShifts.reduce((sum, shift) => sum + scheduledPaidHours(shift.startTime, shift.endTime), 0) +
    scheduledPaidHours(input.startTime, input.endTime);
  if (weeklyHours > settings.maxWeeklyHours) {
    violations.push({
      code: "overtime",
      message: `Weekly hours would reach ${Math.round(weeklyHours * 10) / 10}, above the ${settings.maxWeeklyHours}-hour limit.`,
    });
  }

  const neighbors = [...shifts].sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  for (const shift of neighbors) {
    const before = restHours(shift, input.date, input.startTime);
    const after = restHours(
      { ...shift, date: input.date, startTime: input.startTime, endTime: input.endTime },
      shift.date,
      shift.startTime,
    );
    if ((before > 0 && before < settings.minRestHours) || (after > 0 && after < settings.minRestHours)) {
      violations.push({
        code: "rest",
        message: `Minimum rest of ${settings.minRestHours} hours is not met around ${shift.date} ${shift.startTime}.`,
      });
      break;
    }
  }

  void weekStart;
  return violations;
}

function addDaysSafe(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekStartMonday(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return date.toISOString().slice(0, 10);
}

function weekEndSunday(iso: string) {
  return addDaysSafe(weekStartMonday(iso), 6);
}
