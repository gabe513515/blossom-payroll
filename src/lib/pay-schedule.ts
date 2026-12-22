import type { PayFrequency } from "./types";

export function asPayFrequency(value: unknown): PayFrequency {
  return value === "weekly" ? "weekly" : "biweekly";
}

export function payFrequencyLabel(value: PayFrequency): string {
  return value === "weekly" ? "Weekly" : "Biweekly";
}

export function periodLength(frequency: PayFrequency): number {
  return frequency === "weekly" ? 7 : 14;
}
