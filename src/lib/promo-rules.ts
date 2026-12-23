// Client-safe promo code rules. Keep this file free of database imports so the Billing page can use it.

export const FIRST_MONTH_PROMO_CODE = "FIRSTMONTH";

export const FIRST_MONTH_ANNUAL_MESSAGE =
  "This promo code applies to monthly plans only. Switch to monthly billing to use it.";

export function isFirstMonthPromo(promo: { code: string }): boolean {
  return promo.code.trim().toUpperCase() === FIRST_MONTH_PROMO_CODE;
}

/** FIRSTMONTH is limited to monthly billing so one code can never make a whole year free. */
export function promoBlockedForInterval(promo: { code: string }, interval: "month" | "year"): boolean {
  return isFirstMonthPromo(promo) && interval === "year";
}

/**
 * Codes that must not be typed straight into Stripe Checkout on annual billing,
 * because Stripe has no way to limit a promotion code to monthly prices.
 */
export function hasMonthlyOnlyPromoCodes(codes: { code: string }[]): boolean {
  return codes.some((promo) => isFirstMonthPromo(promo));
}
