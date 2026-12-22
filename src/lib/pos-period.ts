import { addDays, businessToday } from "./dates";

export type PosPeriod = "today" | "7d" | "30d" | "all";

export function parsePosPeriod(value: string | null): PosPeriod {
  if (value === "7d" || value === "30d" || value === "all" || value === "today") return value;
  return "today";
}

export function posPeriodRange(period: PosPeriod, today = businessToday()): {
  startDate: string | null;
  endDate: string | null;
  startIso: string | null;
  endIso: string | null;
  label: string;
} {
  if (period === "all") {
    return { startDate: null, endDate: null, startIso: null, endIso: null, label: "All time" };
  }
  const days = period === "today" ? 0 : period === "7d" ? 6 : 29;
  const startDate = addDays(today, -days);
  const endExclusive = addDays(today, 1);
  return {
    startDate,
    endDate: today,
    startIso: `${startDate}T00:00:00.000Z`,
    endIso: `${endExclusive}T00:00:00.000Z`,
    label: period === "today" ? "Today" : period === "7d" ? "Last 7 days" : "Last 30 days",
  };
}
