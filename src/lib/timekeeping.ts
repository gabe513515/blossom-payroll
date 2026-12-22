import { sql } from "./db";
import { DEFAULT_MEAL_RULES, type MealRules } from "./dates";

export type TimekeepingConfig = MealRules & {
  timezone: string;
  minBreakMinutes: number;
  maxBreakMinutes: number;
  restBreakPaid: boolean;
  overtimeWeeklyHours: number;
  overtimeDailyHours: number | null;
  overtimeMultiplier: number;
  roundingMinutes: number;
  roundingMode: string;
  geofenceRequired: boolean;
  gpsAccuracyThresholdMeters: number;
  holidayMultiplier: number;
  paydayOffsetDays: number;
};

function num(value: string | number | null | undefined, fallback: number): number {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function getTimekeepingConfig(companyId: number): Promise<TimekeepingConfig> {
  await sql(
    `insert into company_timekeeping (company_id) values ($1)
     on conflict (company_id) do nothing`,
    [companyId],
  );
  const rows = await sql<{
    timezone: string;
    payday_offset_days: number | string;
    meal_break_minutes: number | string;
    min_break_minutes: number | string;
    max_break_minutes: number | string;
    meal_required_after_hours: number | string;
    meal_paid: boolean | number;
    rest_break_paid: boolean | number;
    overtime_weekly_hours: number | string;
    overtime_daily_hours: number | string | null;
    overtime_multiplier: number | string;
    rounding_minutes: number | string;
    rounding_mode: string;
    geofence_required: boolean | number;
    gps_accuracy_threshold_meters: number | string;
    holiday_multiplier: number | string;
  }>(
    `select c.timezone, c.payday_offset_days,
            t.meal_break_minutes, t.min_break_minutes, t.max_break_minutes, t.meal_required_after_hours,
            t.meal_paid, t.rest_break_paid, t.overtime_weekly_hours, t.overtime_daily_hours,
            t.overtime_multiplier, t.rounding_minutes, t.rounding_mode, t.geofence_required,
            t.gps_accuracy_threshold_meters, t.holiday_multiplier
     from companies c
     left join company_timekeeping t on t.company_id = c.id
     where c.id = $1`,
    [companyId],
  );
  const row = rows[0];
  return {
    timezone: row?.timezone || "America/Chicago",
    mealBreakMinutes: num(row?.meal_break_minutes, DEFAULT_MEAL_RULES.mealBreakMinutes),
    minBreakMinutes: num(row?.min_break_minutes, 0),
    maxBreakMinutes: num(row?.max_break_minutes, 240),
    mealRequiredAfterHours: num(row?.meal_required_after_hours, DEFAULT_MEAL_RULES.mealRequiredAfterHours),
    mealPaid: Boolean(row?.meal_paid),
    restBreakPaid: row?.rest_break_paid == null ? true : Boolean(row.rest_break_paid),
    overtimeWeeklyHours: num(row?.overtime_weekly_hours, 40),
    overtimeDailyHours: row?.overtime_daily_hours == null || row.overtime_daily_hours === "" ? null : num(row.overtime_daily_hours, 8),
    overtimeMultiplier: num(row?.overtime_multiplier, 1.5),
    roundingMinutes: num(row?.rounding_minutes, 0),
    roundingMode: row?.rounding_mode || "nearest",
    geofenceRequired: row?.geofence_required == null ? true : Boolean(row.geofence_required),
    gpsAccuracyThresholdMeters: num(row?.gps_accuracy_threshold_meters, 100),
    holidayMultiplier: num(row?.holiday_multiplier, 1.5),
    paydayOffsetDays: num(row?.payday_offset_days, 5),
  };
}

export function mealCopy(config: TimekeepingConfig): string {
  const paid = config.mealPaid ? "paid" : "unpaid";
  return `Hours include a ${config.mealBreakMinutes}-minute ${paid} meal on shifts of ${config.mealRequiredAfterHours} hours or more.`;
}
