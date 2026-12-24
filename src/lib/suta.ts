import { roundMoney } from "./labor";

/** Texas Workforce Commission new-employer tax rate (percent). */
export const TEXAS_NEW_EMPLOYER_SUTA_RATE = 2.7;
/** Texas unemployment tax applies to the first $9,000 of each employee's wages per calendar year. */
export const TEXAS_SUTA_WAGE_BASE = 9_000;

export function normalizeSutaRate(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return TEXAS_NEW_EMPLOYER_SUTA_RATE;
  return Math.min(10, Math.max(0, Math.round(parsed * 100) / 100));
}

export type SutaEmployeeInput = {
  employeeId: number;
  workerType?: string | null;
  grossPay: number;
  /** Gross wages paid earlier in the same calendar year. */
  ytdGrossBefore: number;
};

export type SutaEstimate = {
  ratePercent: number;
  wageBase: number;
  taxableWages: number;
  estimatedTax: number;
};

/** Employer Texas SUTA estimate for one pay run. Contractors (1099) are excluded. */
export function estimateTexasSuta(employees: SutaEmployeeInput[], ratePercent: number): SutaEstimate {
  const rate = normalizeSutaRate(ratePercent);
  let taxableWages = 0;
  for (const employee of employees) {
    if (employee.workerType === "1099") continue;
    const before = Math.max(0, employee.ytdGrossBefore);
    const remaining = Math.max(0, TEXAS_SUTA_WAGE_BASE - before);
    taxableWages += Math.min(Math.max(0, employee.grossPay), remaining);
  }
  taxableWages = roundMoney(taxableWages);
  return {
    ratePercent: rate,
    wageBase: TEXAS_SUTA_WAGE_BASE,
    taxableWages,
    estimatedTax: roundMoney(taxableWages * (rate / 100)),
  };
}
