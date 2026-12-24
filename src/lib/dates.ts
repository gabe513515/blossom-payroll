import type { PayFrequency } from "./types";

const DEFAULT_TIMEZONE = "America/Chicago";

/**
 * Current business date as YYYY-MM-DD in the given IANA timezone.
 * Defaults to America/Chicago only when a company timezone is not available.
 */
export function businessToday(timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const DEMO_TODAY = businessToday();
export const PAY_PERIOD_ANCHOR = "2026-12-14";
export const DEFAULT_COMPANY_TIMEZONE = DEFAULT_TIMEZONE;

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatIsoDate(date);
}

export function startOfWeek(iso: string): string {
  const date = parseIsoDate(iso);
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return formatIsoDate(date);
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Pay period containing the given date.
 * - weekly: Monday through Sunday
 * - biweekly: two weeks anchored on PAY_PERIOD_ANCHOR
 * - semimonthly: the 1st through the 15th, then the 16th through the last day of the month
 * - monthly: the 1st through the last day of the month
 */
export function payPeriodFor(iso: string, frequency: PayFrequency = "biweekly"): { start: string; end: string } {
  if (frequency === "semimonthly" || frequency === "monthly") {
    const date = parseIsoDate(iso.slice(0, 10));
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const prefix = year + "-" + pad2(month + 1) + "-";
    const last = lastDayOfMonth(year, month);
    if (frequency === "monthly") return { start: prefix + "01", end: prefix + pad2(last) };
    if (date.getUTCDate() <= 15) return { start: prefix + "01", end: prefix + "15" };
    return { start: prefix + "16", end: prefix + pad2(last) };
  }
  if (frequency === "weekly") {
    const start = startOfWeek(iso);
    return { start, end: addDays(start, 6) };
  }
  const anchor = parseIsoDate(PAY_PERIOD_ANCHOR).getTime();
  const current = parseIsoDate(iso).getTime();
  const dayMs = 86_400_000;
  const diffDays = Math.floor((current - anchor) / dayMs);
  const periodIndex = Math.floor(diffDays / 14);
  const start = addDays(PAY_PERIOD_ANCHOR, periodIndex * 14);
  return { start, end: addDays(start, 13) };
}

/**
 * Moves a pay period forward (positive) or backward (negative) by whole periods.
 * Works for every schedule, including semimonthly and monthly periods whose length changes by month.
 */
export function shiftPayPeriod(
  period: { start: string; end: string },
  frequency: PayFrequency,
  direction: number,
): { start: string; end: string } {
  let current = payPeriodFor(period.start, frequency);
  const steps = Math.trunc(direction);
  for (let i = 0; i < Math.abs(steps); i++) {
    current = steps > 0 ? payPeriodFor(addDays(current.end, 1), frequency) : payPeriodFor(addDays(current.start, -1), frequency);
  }
  return current;
}

export function lastClosedPayPeriod(
  today: string,
  frequency: PayFrequency = "biweekly",
): { start: string; end: string } {
  const current = payPeriodFor(today, frequency);
  if (current.end < today) return current;
  return payPeriodFor(addDays(current.start, -1), frequency);
}

export function formatDayLabel(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatLongDate(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatRange(start: string, end: string): string {
  if (start === end) {
    return parseIsoDate(start).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const startDate = parseIsoDate(start);
  const endDate = parseIsoDate(end);
  const startLabel = startDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const endLabel = endDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${startLabel} – ${endLabel}`;
}

export function minutesFromTime(value: string): number {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

export function timeFromMinutes(total: number): string {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTime(value: string): string {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function minutesBetween(start: string, end: string): number {
  const startMinutes = minutesFromTime(start);
  const endMinutes = minutesFromTime(end);
  if (endMinutes === startMinutes) return 0;
  if (endMinutes > startMinutes) return endMinutes - startMinutes;
  return 24 * 60 - startMinutes + endMinutes;
}

export function hoursBetween(start: string, end: string): number {
  return minutesBetween(start, end) / 60;
}

export function isOvernight(start: string, end: string): boolean {
  return minutesFromTime(end) < minutesFromTime(start);
}

export type MealRules = {
  mealBreakMinutes: number;
  mealRequiredAfterHours: number;
  mealPaid: boolean;
};

export const DEFAULT_MEAL_RULES: MealRules = {
  mealBreakMinutes: 30,
  mealRequiredAfterHours: 6,
  mealPaid: false,
};

export function scheduledPaidHours(start: string, end: string, rules: MealRules = DEFAULT_MEAL_RULES): number {
  const duration = hoursBetween(start, end);
  if (rules.mealPaid) return duration;
  return duration >= rules.mealRequiredAfterHours
    ? Math.max(0, duration - rules.mealBreakMinutes / 60)
    : duration;
}

export function roundPunchMinutes(totalMinutes: number, roundingMinutes: number, mode: string): number {
  if (!roundingMinutes || roundingMinutes <= 0) return totalMinutes;
  const remainder = totalMinutes % roundingMinutes;
  if (mode === "up") return remainder === 0 ? totalMinutes : totalMinutes + (roundingMinutes - remainder);
  // Down rounding is rejected by FLSA guardrails; treat any leftover "down" setting as nearest.
  return remainder * 2 >= roundingMinutes ? totalMinutes + (roundingMinutes - remainder) : totalMinutes - remainder;
}

export function paidHours(
  clockIn: string,
  clockOut: string,
  breakMinutes: number,
  options?: { mealPaid?: boolean; roundingMinutes?: number; roundingMode?: string },
): number {
  let worked = minutesBetween(clockIn, clockOut);
  if (options?.roundingMinutes) {
    worked = roundPunchMinutes(worked, options.roundingMinutes, options.roundingMode ?? "nearest");
  }
  const unpaidBreak = options?.mealPaid ? 0 : breakMinutes;
  return Math.max(0, worked - unpaidBreak) / 60;
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseIsoDate(value).getTime());
}

export function isTime(value: string): boolean {
  return /^\d{2}:\d{2}$/.test(value) && minutesFromTime(value) < 24 * 60;
}

export function localDateTime(timeZone: string, at = new Date()): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone || DEFAULT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
  return { date, time };
}

/**
 * Business calendar date (YYYY-MM-DD) for a stored timestamp.
 *
 * Database timestamps are stored in UTC (Postgres timestamptz rendered as text,
 * or SQLite CURRENT_TIMESTAMP). Taking the first 10 characters gives the UTC
 * date, which rolls over to tomorrow at 6 PM Central. Convert into the business
 * timezone instead so evening sales stay on the day they happened.
 */
export function businessDateOf(timestamp: string, timeZone = DEFAULT_TIMEZONE): string {
  const raw = timestamp.trim();
  if (!raw) return "";
  let normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  // Postgres may render the offset as "+00" or "-06"; JS needs "+00:00".
  normalized = normalized.replace(/([+-]\d{2})$/, "$1:00");
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(normalized)) normalized += "Z";
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
