export type BillingInterval = "month" | "year" | "semimonthly";

export const POS_ADDON_ANNUAL_CENTS = 100000;

/** Semimonthly billing charges every 2 weeks (Stripe: interval "week", interval_count 2), 26 charges a year. */
export const SEMIMONTHLY_CHARGES_PER_YEAR = 26;

export function parseBillingInterval(value: unknown): BillingInterval {
  if (value === "year" || value === "annual") return "year";
  if (value === "semimonthly" || value === "biweekly" || value === "twice_monthly") return "semimonthly";
  return "month";
}

export function annualFromMonthlyCents(monthlyCents: number): number {
  return Math.round(monthlyCents) * 10;
}

export function annualFromMonthlyPrice(monthlyPrice: number): number {
  return Math.round(monthlyPrice) * 10;
}

/** Every-2-weeks price that adds up to the same yearly cost as monthly billing (monthly x 12 / 26). */
export function semimonthlyFromMonthlyCents(monthlyCents: number): number {
  return Math.round((Math.round(monthlyCents) * 12) / SEMIMONTHLY_CHARGES_PER_YEAR);
}

export function unitAmountForInterval(monthlyCents: number, interval: BillingInterval): number {
  const monthly = Math.round(monthlyCents);
  if (interval === "year") return annualFromMonthlyCents(monthly);
  if (interval === "semimonthly") return semimonthlyFromMonthlyCents(monthly);
  return monthly;
}

export function posAddonAmountCents(interval: BillingInterval): number {
  if (interval === "year") return POS_ADDON_ANNUAL_CENTS;
  if (interval === "semimonthly") return semimonthlyFromMonthlyCents(10000);
  return 10000;
}

/** Stripe recurring settings for a billing interval. */
export function stripeRecurring(interval: BillingInterval): { interval: "month" | "year" | "week"; interval_count?: number } {
  if (interval === "year") return { interval: "year" };
  if (interval === "semimonthly") return { interval: "week", interval_count: 2 };
  return { interval: "month" };
}

export function intervalLabel(interval: BillingInterval): string {
  if (interval === "year") return "year";
  if (interval === "semimonthly") return "2 weeks";
  return "month";
}

export function intervalSuffix(interval: BillingInterval): string {
  if (interval === "year") return "/ year";
  if (interval === "semimonthly") return "/ 2 weeks";
  return "/ month";
}

export function persistableInterval(value: string | null | undefined): BillingInterval {
  return parseBillingInterval(value);
}

/** Dollar price for one billing period, starting from the monthly price in dollars. */
export function priceForInterval(monthlyPrice: number, interval: BillingInterval): number {
  return unitAmountForInterval(Math.round(monthlyPrice * 100), interval) / 100;
}

export function formatPriceForInterval(monthlyPrice: number, interval: BillingInterval): string {
  const value = priceForInterval(monthlyPrice, interval);
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: value % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}
