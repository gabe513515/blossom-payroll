import {
  hoursBetween,
  minutesBetween,
  minutesFromTime,
  parseIsoDate,
  timeFromMinutes,
  type MealRules,
} from "./dates";

export type ScheduleActivity = "WRK" | "MEAL";

export type ClockShift = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  overnight?: boolean;
  notes: string;
  role: string;
  departmentName: string;
};

export type ScheduleSegment = {
  shiftId: number;
  startTime: string;
  endTime: string;
  activity: ScheduleActivity;
  role: string;
  departmentName: string;
  notes: string;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function nthWeekdayOfMonth(year: number, monthIndex: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const offset = (weekday - first + 7) % 7;
  return 1 + offset + (n - 1) * 7;
}

function lastWeekdayOfMonth(year: number, monthIndex: number, weekday: number): number {
  const lastDate = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const lastDay = new Date(Date.UTC(year, monthIndex, lastDate)).getUTCDay();
  return lastDate - ((lastDay - weekday + 7) % 7);
}

/** US federal holiday name for a calendar date, or null on a regular day. */
export function holidayLabel(iso: string): string | null {
  const date = parseIsoDate(iso);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  if (month === 0 && day === 1) return "New Year's Day";
  if (month === 0 && day === nthWeekdayOfMonth(year, 0, 1, 3)) return "Martin Luther King Jr. Day";
  if (month === 1 && day === nthWeekdayOfMonth(year, 1, 1, 3)) return "Presidents Day";
  if (month === 4 && day === lastWeekdayOfMonth(year, 4, 1)) return "Memorial Day";
  if (month === 5 && day === 19) return "Juneteenth";
  if (month === 6 && day === 4) return "Independence Day";
  if (month === 8 && day === nthWeekdayOfMonth(year, 8, 1, 1)) return "Labor Day";
  if (month === 9 && day === nthWeekdayOfMonth(year, 9, 1, 2)) return "Columbus Day";
  if (month === 10 && day === 11) return "Veterans Day";
  if (month === 10 && day === nthWeekdayOfMonth(year, 10, 4, 4)) return "Thanksgiving Day";
  if (month === 11 && day === 24) return "Christmas Eve";
  if (month === 11 && day === 25) return "Christmas Day";
  if (month === 11 && day === 31) return "New Year's Eve";
  return null;
}

export function formatWeekSpan(start: string, end: string): string {
  const startDate = parseIsoDate(start);
  const endDate = parseIsoDate(end);
  const startLabel = startDate.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const endLabel = endDate.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${startLabel} - ${endLabel}`;
}

export function formatCompactTime(value: string): string {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const suffix = hours >= 12 ? "p" : "a";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")}${suffix}`;
}

export function formatShiftPill(startTime: string, endTime: string): string {
  return `${formatCompactTime(startTime)}-${formatCompactTime(endTime)}`;
}

function parseStamp(timestamp: string): Date | null {
  const raw = timestamp.trim();
  if (!raw) return null;
  let normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  normalized = normalized.replace(/([+-]\d{2})$/, "$1:00");
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(normalized)) normalized += "Z";
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function punchStateLabel(punchType: string | null | undefined): string {
  if (punchType === "clock_out") return "OFF";
  if (punchType === "meal_start") return "MEAL";
  if (punchType === "break_start") return "BREAK";
  if (punchType === "clock_in" || punchType === "meal_end" || punchType === "break_end") return "ON";
  return "OFF";
}

export function formatLastClock(timestamp: string | null | undefined, punchType: string | null | undefined, timeZone: string): string {
  if (!timestamp) return "No punches yet";
  const date = parseStamp(timestamp);
  if (!date) return "No punches yet";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || "America/Chicago",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).formatToParts(date);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = lookup.hour ?? "";
  const minute = lookup.minute ?? "00";
  const suffix = (lookup.dayPeriod ?? "").toLowerCase().startsWith("p") ? "p" : "a";
  return `${lookup.weekday} ${lookup.month} ${lookup.day}, ${lookup.year} ${hour}:${minute}${suffix} - ${punchStateLabel(punchType)}`;
}

export function formatLiveClock(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || "America/Chicago",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(now);
}

export function weekdayShort(iso: string): string {
  return WEEKDAYS[parseIsoDate(iso).getUTCDay()] ?? "";
}

export function dayNumber(iso: string): string {
  return String(parseIsoDate(iso).getUTCDate());
}

export function monthShort(iso: string): string {
  return MONTHS[parseIsoDate(iso).getUTCMonth()] ?? "";
}

export function segmentsForShift(shift: ClockShift, rules: MealRules): ScheduleSegment[] {
  const base = {
    shiftId: shift.id,
    role: shift.role,
    departmentName: shift.departmentName,
    notes: shift.notes,
  };
  const durationHours = hoursBetween(shift.startTime, shift.endTime);
  const mealMinutes = Math.max(0, Math.round(rules.mealBreakMinutes));
  if (durationHours < rules.mealRequiredAfterHours || mealMinutes <= 0) {
    return [{ ...base, startTime: shift.startTime, endTime: shift.endTime, activity: "WRK" }];
  }
  const durationMin = minutesBetween(shift.startTime, shift.endTime);
  if (durationMin <= mealMinutes) {
    return [{ ...base, startTime: shift.startTime, endTime: shift.endTime, activity: "WRK" }];
  }
  const startMin = minutesFromTime(shift.startTime);
  const mealOffset = Math.floor((durationMin - mealMinutes) / 2);
  const mealStart = timeFromMinutes(startMin + mealOffset);
  const mealEnd = timeFromMinutes(startMin + mealOffset + mealMinutes);
  const segments: ScheduleSegment[] = [];
  if (mealStart !== shift.startTime) {
    segments.push({ ...base, startTime: shift.startTime, endTime: mealStart, activity: "WRK" });
  }
  segments.push({ ...base, startTime: mealStart, endTime: mealEnd, activity: "MEAL" });
  if (mealEnd !== shift.endTime) {
    segments.push({ ...base, startTime: mealEnd, endTime: shift.endTime, activity: "WRK" });
  }
  return segments;
}

export function punchTypeLabel(type: string): string {
  return type.replaceAll("_", " ");
}
