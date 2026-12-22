import { sql } from "./db";
import { HttpError } from "./validate";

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
  const row = rows[0];
  if (!row || !(row.active === true || row.active === 1)) {
    throw new HttpError(400, "That promo code is not valid.");
  }
  const percentOff = Number(row.percent_off);
  if (!Number.isFinite(percentOff) || percentOff <= 0 || percentOff > 100) {
    throw new HttpError(400, "That promo code is not valid.");
  }
  return {
    code: row.code,
    percentOff,
    duration: row.duration || "once",
    note: row.note || "",
  };
}

export function discountedMonthlyPrice(monthlyPrice: number, percentOff: number): number {
  return Math.round(monthlyPrice * (100 - percentOff)) / 100;
}
