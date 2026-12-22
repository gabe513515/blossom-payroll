export type BillingInterval = "month" | "year";

export const POS_ADDON_ANNUAL_CENTS = 100000;

export function parseBillingInterval(value: unknown): BillingInterval {
  return value === "year" || value === "annual" ? "year" : "month";
}

export function annualFromMonthlyCents(monthlyCents: number): number {
  return Math.round(monthlyCents) * 10;
}

export function annualFromMonthlyPrice(monthlyPrice: number): number {
  return Math.round(monthlyPrice) * 10;
}

export function unitAmountForInterval(monthlyCents: number, interval: BillingInterval): number {
  const monthly = Math.round(monthlyCents);
  return interval === "year" ? annualFromMonthlyCents(monthly) : monthly;
}

export function posAddonAmountCents(interval: BillingInterval): number {
  return interval === "year" ? POS_ADDON_ANNUAL_CENTS : 10000;
}

export function intervalLabel(interval: BillingInterval): string {
  return interval === "year" ? "year" : "month";
}

export function intervalSuffix(interval: BillingInterval): string {
  return interval === "year" ? "/ year" : "/ month";
}

export function persistableInterval(value: string | null | undefined): BillingInterval {
  return parseBillingInterval(value);
}
