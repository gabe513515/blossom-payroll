import { roundMoney } from "./labor";

/** Texas Workforce Commission new-employer tax rate (percent). */
export const TEXAS_NEW_EMPLOYER_SUTA_RATE = 2.7;
/** Texas unemployment tax applies to the first $9,000 of each employee's wages per calendar year. */
export const TEXAS_SUTA_WAGE_BASE = 9_000;

export type SutaStateRule = {
  wageBase: number;
  newEmployerRate: number;
};

/** 2026 SUTA taxable wage bases and typical new-employer rates (percent). */
export const SUTA_RULES: Record<string, SutaStateRule> = {
  AL: { wageBase: 8000, newEmployerRate: 2.7 },
  AK: { wageBase: 51700, newEmployerRate: 1.0 },
  AZ: { wageBase: 8000, newEmployerRate: 2.0 },
  AR: { wageBase: 7000, newEmployerRate: 2.0 },
  CA: { wageBase: 7000, newEmployerRate: 3.4 },
  CO: { wageBase: 27200, newEmployerRate: 1.7 },
  CT: { wageBase: 26100, newEmployerRate: 2.5 },
  DE: { wageBase: 14500, newEmployerRate: 1.8 },
  DC: { wageBase: 9000, newEmployerRate: 2.7 },
  FL: { wageBase: 7000, newEmployerRate: 2.7 },
  GA: { wageBase: 9500, newEmployerRate: 2.64 },
  HI: { wageBase: 62000, newEmployerRate: 2.4 },
  ID: { wageBase: 55300, newEmployerRate: 1.0 },
  IL: { wageBase: 13916, newEmployerRate: 3.175 },
  IN: { wageBase: 9500, newEmployerRate: 2.5 },
  IA: { wageBase: 38200, newEmployerRate: 1.0 },
  KS: { wageBase: 14000, newEmployerRate: 1.75 },
  KY: { wageBase: 11700, newEmployerRate: 2.7 },
  LA: { wageBase: 7700, newEmployerRate: 2.7 },
  ME: { wageBase: 12000, newEmployerRate: 2.11 },
  MD: { wageBase: 8500, newEmployerRate: 2.6 },
  MA: { wageBase: 15000, newEmployerRate: 2.42 },
  MI: { wageBase: 9000, newEmployerRate: 2.7 },
  MN: { wageBase: 43000, newEmployerRate: 1.0 },
  MS: { wageBase: 14000, newEmployerRate: 1.0 },
  MO: { wageBase: 9500, newEmployerRate: 2.376 },
  MT: { wageBase: 45200, newEmployerRate: 1.0 },
  NE: { wageBase: 9000, newEmployerRate: 1.25 },
  NV: { wageBase: 41800, newEmployerRate: 2.95 },
  NH: { wageBase: 14000, newEmployerRate: 1.7 },
  NJ: { wageBase: 43300, newEmployerRate: 2.8 },
  NM: { wageBase: 33200, newEmployerRate: 1.0 },
  NY: { wageBase: 12800, newEmployerRate: 4.025 },
  NC: { wageBase: 32600, newEmployerRate: 1.0 },
  ND: { wageBase: 45100, newEmployerRate: 1.0 },
  OH: { wageBase: 9000, newEmployerRate: 2.7 },
  OK: { wageBase: 28200, newEmployerRate: 1.5 },
  OR: { wageBase: 54300, newEmployerRate: 2.1 },
  PA: { wageBase: 10000, newEmployerRate: 3.822 },
  RI: { wageBase: 29800, newEmployerRate: 1.21 },
  SC: { wageBase: 14000, newEmployerRate: 0.55 },
  SD: { wageBase: 15000, newEmployerRate: 1.2 },
  TN: { wageBase: 7000, newEmployerRate: 2.7 },
  TX: { wageBase: 9000, newEmployerRate: 2.7 },
  UT: { wageBase: 48900, newEmployerRate: 1.1 },
  VT: { wageBase: 14800, newEmployerRate: 1.0 },
  VA: { wageBase: 8000, newEmployerRate: 2.5 },
  WA: { wageBase: 72800, newEmployerRate: 1.0 },
  WV: { wageBase: 9521, newEmployerRate: 2.7 },
  WI: { wageBase: 14000, newEmployerRate: 3.05 },
  WY: { wageBase: 30900, newEmployerRate: 1.0 },
};

export type DisabilityRule = {
  sdiRate: number;
  sdiWageBase: number | null;
  pfmlRate: number;
  pfmlWageBase: number | null;
  label: string;
};

/** Employee statutory disability / paid family leave withholding rates. */
export const DISABILITY_RULES: Record<string, DisabilityRule> = {
  CA: { sdiRate: 0.012, sdiWageBase: null, pfmlRate: 0, pfmlWageBase: null, label: "CA SDI" },
  NY: { sdiRate: 0.005, sdiWageBase: 0, pfmlRate: 0.00388, pfmlWageBase: 91100, label: "NY DBL/PFL" },
  NJ: { sdiRate: 0.0019, sdiWageBase: 165400, pfmlRate: 0.0023, pfmlWageBase: 165400, label: "NJ TDI/FLI" },
  WA: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.0092, pfmlWageBase: 176100, label: "WA PFML" },
  MA: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.0088, pfmlWageBase: 176100, label: "MA PFML" },
  CO: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.009, pfmlWageBase: 176100, label: "CO FAMLI" },
  OR: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.006, pfmlWageBase: 176100, label: "OR Paid Leave" },
  CT: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.005, pfmlWageBase: 176100, label: "CT PFML" },
  RI: { sdiRate: 0.013, sdiWageBase: 87000, pfmlRate: 0, pfmlWageBase: null, label: "RI TDI" },
  HI: { sdiRate: 0.005, sdiWageBase: 74041, pfmlRate: 0, pfmlWageBase: null, label: "HI TDI" },
  DE: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.008, pfmlWageBase: 176100, label: "DE PFML" },
  MD: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.009, pfmlWageBase: 176100, label: "MD FAMLI" },
  MN: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.007, pfmlWageBase: 176100, label: "MN Paid Leave" },
  ME: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.005, pfmlWageBase: 176100, label: "ME PFML" },
};

export function normalizeSutaRate(value: unknown, fallback = TEXAS_NEW_EMPLOYER_SUTA_RATE): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(10, Math.max(0, Math.round(parsed * 100) / 100));
}

export function sutaRuleFor(state: string): SutaStateRule {
  const code = state.trim().toUpperCase();
  if (SUTA_RULES[code]) return SUTA_RULES[code];
  return { wageBase: 0, newEmployerRate: 0 };
}

export type SutaEmployeeInput = {
  employeeId: number;
  workerType?: string | null;
  grossPay: number;
  ytdGrossBefore: number;
};

export type SutaEstimate = {
  ratePercent: number;
  wageBase: number;
  taxableWages: number;
  estimatedTax: number;
  state: string;
};

export function estimateSuta(
  employees: SutaEmployeeInput[],
  ratePercent: number | null,
  state = "TX",
): SutaEstimate {
  const rule = sutaRuleFor(state);
  const rate = normalizeSutaRate(ratePercent ?? rule.newEmployerRate, rule.newEmployerRate);
  let taxableWages = 0;
  for (const employee of employees) {
    if (employee.workerType === "1099") continue;
    const before = Math.max(0, employee.ytdGrossBefore);
    const remaining = Math.max(0, rule.wageBase - before);
    taxableWages += Math.min(Math.max(0, employee.grossPay), remaining);
  }
  taxableWages = roundMoney(taxableWages);
  return {
    ratePercent: rate,
    wageBase: rule.wageBase,
    taxableWages,
    estimatedTax: roundMoney(taxableWages * (rate / 100)),
    state: state.trim().toUpperCase() || "TX",
  };
}

/** Employer Texas SUTA estimate for one pay run. Contractors (1099) are excluded. */
export function estimateTexasSuta(employees: SutaEmployeeInput[], ratePercent: number): SutaEstimate {
  return estimateSuta(employees, ratePercent, "TX");
}

function cappedWage(wages: number, ytd: number, base: number | null): number {
  if (base == null) return Math.max(0, wages);
  if (base === 0) return 0;
  const remaining = Math.max(0, base - Math.max(0, ytd));
  return Math.min(Math.max(0, wages), remaining);
}

export function calculateDisabilityWithholding(input: {
  state: string;
  wages: number;
  ytdWages?: number;
  workerType?: string;
}): { sdi: number; pfml: number; total: number } {
  if (input.workerType === "1099") return { sdi: 0, pfml: 0, total: 0 };
  const rule = DISABILITY_RULES[input.state.trim().toUpperCase()];
  if (!rule) return { sdi: 0, pfml: 0, total: 0 };
  const ytd = Math.max(0, input.ytdWages ?? 0);
  let sdi = 0;
  if (rule.sdiRate > 0) {
    if (input.state.toUpperCase() === "NY") {
      sdi = roundMoney(Math.min(0.6, Math.max(0, input.wages) * rule.sdiRate));
    } else {
      sdi = roundMoney(cappedWage(input.wages, ytd, rule.sdiWageBase) * rule.sdiRate);
    }
  }
  const pfml = rule.pfmlRate > 0 ? roundMoney(cappedWage(input.wages, ytd, rule.pfmlWageBase) * rule.pfmlRate) : 0;
  return { sdi, pfml, total: roundMoney(sdi + pfml) };
}
