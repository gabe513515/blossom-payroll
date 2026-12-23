import { sql } from "./db";
import {
  FIRST_MONTH_ANNUAL_MESSAGE,
  FIRST_MONTH_PROMO_CODE,
  hasMonthlyOnlyPromoCodes,
  isFirstMonthPromo,
  promoBlockedForInterval,
} from "./promo-rules";
import { HttpError } from "./validate";

export {
  FIRST_MONTH_ANNUAL_MESSAGE,
  FIRST_MONTH_PROMO_CODE,
  hasMonthlyOnlyPromoCodes,
  isFirstMonthPromo,
  promoBlockedForInterval,
};

export type PromoCode = {
  code: string;
  percentOff: number;
  duration: string;
  note: string;
};

export function normalizePromoCode(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new HttpError(400, "Promo code must be text.");
  return value.trim().toUpperCase();
}

function promoFromRow(row: {
  code: string;
  percent_off: number | string;
  duration: string;
  active: boolean | number;
  note: string;
}): PromoCode | null {
  if (!(row.active === true || row.active === 1)) return null;
  const percentOff = Number(row.percent_off);
  if (!Number.isFinite(percentOff) || percentOff <= 0 || percentOff > 100) return null;
  return {
    code: row.code,
    percentOff,
    duration: row.duration || "once",
    note: row.note || "",
  };
}

export async function lookupPromoCode(raw: unknown): Promise<PromoCode | null> {
  const code = normalizePromoCode(raw);
  if (!code) return null;
  const rows = await sql<{
    code: string;
    percent_off: number | string;
    duration: string;
    active: boolean | number;
    note: string;
  }>("select code, percent_off, duration, active, note from promo_codes where upper(code) = $1", [code]);
  const promo = rows[0] ? promoFromRow(rows[0]) : null;
  if (!promo) {
    throw new HttpError(400, "That promo code is not valid.");
  }
  return promo;
}

export async function listActivePromoCodes(): Promise<PromoCode[]> {
  const rows = await sql<{
    code: string;
    percent_off: number | string;
    duration: string;
    active: boolean | number;
    note: string;
  }>("select code, percent_off, duration, active, note from promo_codes");
  return rows.map(promoFromRow).filter((promo): promo is PromoCode => promo != null);
}

export const FOUNDER_PROMO: PromoCode = {
  code: "ADMINKEY12",
  percentOff: 100,
  duration: "forever",
  note: "Founder complimentary full-access promo code",
};

export function promoCodesForStripeSync(codes: PromoCode[]): PromoCode[] {
  if (codes.some((promo) => promo.code.toUpperCase() === FOUNDER_PROMO.code)) return codes;
  return [...codes, FOUNDER_PROMO];
}

/**
 * Only a 100% off code that lasts forever (ADMINKEY12) unlocks a company without payment.
 * A 100% off "once" code such as FIRSTMONTH makes the first billing cycle free at Stripe
 * Checkout, and the company pays normally after that.
 */
export function isComplimentaryPromo(promo: Pick<PromoCode, "percentOff" | "duration">): boolean {
  return promo.percentOff >= 100 && promo.duration === "forever";
}

export function partialPromoAppliedMessage(code: string, percentOff: number): string {
  if (percentOff >= 100) {
    return `Code ${code} applied. Your first month is free on monthly billing, and the discount will be included at checkout.`;
  }
  return `Code ${code} applied. ${percentOff}% off will be included at checkout.`;
}

export function discountedMonthlyPrice(monthlyPrice: number, percentOff: number): number {
  return Math.round(monthlyPrice * (100 - percentOff)) / 100;
}
