/**
 * Current business date (America/Chicago) as YYYY-MM-DD.
 *
 * This used to be a fixed demo date ("2026-12-21"), which froze the schedule,
 * timesheets, and payroll screens on that day and, because payroll can only be
 * run after a pay period ends (end < DEMO_TODAY), would have permanently blocked
 * payroll for every pay period ending on or after Dec 21, 2026.
 */
export function businessToday(): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const DEMO_TODAY = businessToday();
export const PAY_PERIOD_ANCHOR = "2026-12-14";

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

export function payPeriodFor(iso: string, frequency: "weekly" | "biweekly" = "biweekly"): { start: string; end: string } {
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

export function lastClosedPayPeriod(
  today: string,
  frequency: "weekly" | "biweekly" = "biweekly",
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
    year: "numeric",
    timeZone: "UTC",
  });
  return `${startLabel} – ${endLabel}`;
}

export function minutesFromTime(value: string): number {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

export function timeFromMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTime(value: string): string {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function hoursBetween(start: string, end: string): number {
  return Math.max(0, minutesFromTime(end) - minutesFromTime(start)) / 60;
}

export function scheduledPaidHours(start: string, end: string): number {
  const duration = hoursBetween(start, end);
  return duration >= 6 ? Math.max(0, duration - 0.5) : duration;
}

export function paidHours(clockIn: string, clockOut: string, breakMinutes: number): number {
  const worked = minutesFromTime(clockOut) - minutesFromTime(clockIn) - breakMinutes;
  return Math.max(0, worked) / 60;
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseIsoDate(value).getTime());
}

export function isTime(value: string): boolean {
  return /^\d{2}:\d{2}$/.test(value) && minutesFromTime(value) < 24 * 60;
}
