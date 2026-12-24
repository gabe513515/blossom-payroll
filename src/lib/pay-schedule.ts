import type { PayFrequency } from "./types";

export const PAY_FREQUENCIES: PayFrequency[] = ["weekly", "biweekly", "semimonthly", "monthly"];

export function isPayFrequency(value: unknown): value is PayFrequency {
  return typeof value === "string" && (PAY_FREQUENCIES as string[]).includes(value);
}

export function asPayFrequency(value: unknown): PayFrequency {
  return isPayFrequency(value) ? value : "biweekly";
}

export function payFrequencyLabel(value: PayFrequency): string {
  if (value === "weekly") return "Weekly";
  if (value === "semimonthly") return "Semimonthly";
  if (value === "monthly") return "Monthly";
  return "Biweekly";
}

/** Number of pay periods in a calendar year. */
export function periodsPerYear(frequency: PayFrequency): number {
  if (frequency === "weekly") return 52;
  if (frequency === "semimonthly") return 24;
  if (frequency === "monthly") return 12;
  return 26;
}

/** Nominal length in days, used only for rough estimates. Semimonthly and monthly periods vary by month. */
export function periodLength(frequency: PayFrequency): number {
  if (frequency === "weekly") return 7;
  if (frequency === "semimonthly") return 15;
  if (frequency === "monthly") return 30;
  return 14;
}
