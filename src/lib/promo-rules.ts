// Client-safe promo code rules. Keep this file free of database imports so the Billing page can use it.

// Stored as character codes so the plain code never ships inside a browser JS bundle.
// Decodes to the monthly-only first-month-free promo code.
const FIRST_MONTH_PROMO_CODES = [70, 73, 82, 83, 84, 77, 79, 78, 84, 72];
export const FIRST_MONTH_PROMO_CODE = String.fromCharCode(...FIRST_MONTH_PROMO_CODES);

export const FIRST_MONTH_ANNUAL_MESSAGE =
  "This promo code applies to monthly plans only. Switch to monthly billing to use it.";

export function isFirstMonthPromo(promo: { code: string }): boolean {
  return promo.code.trim().toUpperCase() === FIRST_MONTH_PROMO_CODE;
}

/** The first-month-free code is limited to monthly billing so one code can never make a whole year free. */
export function promoBlockedForInterval(promo: { code: string }, interval: "month" | "year" | "semimonthly"): boolean {
  return isFirstMonthPromo(promo) && interval !== "month";
}

/**
 * Codes that must not be typed straight into Stripe Checkout on annual billing,
 * because Stripe has no way to limit a promotion code to monthly prices.
 */
export function hasMonthlyOnlyPromoCodes(codes: { code: string }[]): boolean {
  return codes.some((promo) => isFirstMonthPromo(promo));
}
