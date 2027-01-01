import { roundMoney } from "./labor";
import { resolveTaxYear, type SupportedTaxYear } from "./tax-year";

/** Texas Workforce Commission new-employer tax rate (percent). */
export const TEXAS_NEW_EMPLOYER_SUTA_RATE = 2.7;
/** Texas unemployment tax applies to the first $9,000 of each employee's wages per calendar year. */
export const TEXAS_SUTA_WAGE_BASE = 9_000;

export type SutaStateRule = {
  wageBase: number;
  newEmployerRate: number;
};

/** 2026 SUTA taxable wage bases and typical new-employer rates (percent) — preserved unchanged for 2026 runs. */
export const SUTA_RULES_2026: Record<string, SutaStateRule> = {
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

/**
 * 2027 SUTA taxable wage bases and typical new-employer rates (percent).
 * Official 2027 updates verified from state labor departments:
 * - CO: $32,100 — https://cdle.colorado.gov/ui/employers/requirements/premiums/premium-rates
 * - CT: $27,900, 1.9% new employer — https://portal.ct.gov/dol/divisions/unemployment-insurance-tax/important-information-regarding-unemployment-insurance-tax-and-benefits-for-2027
 * - NJ: $46,400 — https://www.nj.gov/labor/lwdhome/press/2026/20261221_benefit_rates.shtml
 * - NY: $18,600 — https://dol.ny.gov/bizserve/ui/prg/rate/wbarchive
 * - OR: $58,600, 2.1% new employer — https://www.oregon.gov/employ/businesses/pages/current-tax-rate.aspx
 * - TX: $9,000, 2.7% new employer (verified unchanged) — https://www.twc.texas.gov/programs/unemployment-tax/tax-rates
 * Other states carry forward 2026 values where statutory or pending official 2027 publication.
 */
export const SUTA_RULES_2027: Record<string, SutaStateRule> = {
  ...SUTA_RULES_2026,
  CO: { wageBase: 32100, newEmployerRate: 1.7 },
  CT: { wageBase: 27900, newEmployerRate: 1.9 },
  NJ: { wageBase: 46400, newEmployerRate: 2.8 },
  NY: { wageBase: 18600, newEmployerRate: 4.025 },
  OR: { wageBase: 58600, newEmployerRate: 2.1 },
  TX: { wageBase: 9000, newEmployerRate: 2.7 },
};

export const SUTA_RULES_BY_YEAR: Record<SupportedTaxYear, Record<string, SutaStateRule>> = {
  2026: SUTA_RULES_2026,
  2027: SUTA_RULES_2027,
};

/** Default (current tax year: 2027) SUTA taxable wage bases and new-employer rates. */
export const SUTA_RULES: Record<string, SutaStateRule> = SUTA_RULES_2027;

export type DisabilityRule = {
  sdiRate: number;
  sdiWageBase: number | null;
  pfmlRate: number;
  pfmlWageBase: number | null;
  label: string;
};

/** 2026 employee statutory disability / paid family leave withholding rates (preserved unchanged for 2026 runs). */
export const DISABILITY_RULES_2026: Record<string, DisabilityRule> = {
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

/**
 * 2027 employee statutory disability / paid family leave withholding rates.
 * Official 2027 updates verified from state agencies:
 * - NY PFL: 0.452%, annual max $451.81 ($99,958 wage cap) — https://www.dfs.ny.gov/apps-and-licensing/health-insurers/pfl-rate-decision-2027-page
 * - NJ TDI/FLI: $177,100 worker taxable wage base — https://www.nj.gov/labor/lwdhome/press/2026/20261221_benefit_rates.shtml
 * - WA PFML: 1.2% total × 70.7% employee share = 0.8484%, capped at 2027 SS wage base ($192,300) — https://paidleave.wa.gov/updates/
 * - MA PFML: capped at 2027 SS wage base ($192,300) — https://www.mass.gov/info-details/paid-family-and-medical-leave-employer-contribution-rates-and-calculator
 * - OR Paid Leave: 1.0% total (0.6% employee share), capped at 2027 SS wage base ($192,300) — https://www.oregon.gov/employ/businesses/pages/current-tax-rate.aspx
 * - CO FAMLI: wage base aligned to 2027 SS wage base ($192,300); rate carried forward pending confirmation.
 * - CA SDI: PENDING verification (edd.ca.gov returned 403 to automated fetch); carrying forward 2026 1.2%.
 */
export const DISABILITY_RULES_2027: Record<string, DisabilityRule> = {
  ...DISABILITY_RULES_2026,
  NY: { sdiRate: 0.005, sdiWageBase: 0, pfmlRate: 0.00452, pfmlWageBase: 99958, label: "NY DBL/PFL" },
  NJ: { sdiRate: 0.0019, sdiWageBase: 177100, pfmlRate: 0.0023, pfmlWageBase: 177100, label: "NJ TDI/FLI" },
  WA: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.008484, pfmlWageBase: 192300, label: "WA PFML" },
  MA: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.0088, pfmlWageBase: 192300, label: "MA PFML" },
  CO: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.009, pfmlWageBase: 192300, label: "CO FAMLI" },
  OR: { sdiRate: 0, sdiWageBase: null, pfmlRate: 0.006, pfmlWageBase: 192300, label: "OR Paid Leave" },
};

export const DISABILITY_RULES_BY_YEAR: Record<SupportedTaxYear, Record<string, DisabilityRule>> = {
  2026: DISABILITY_RULES_2026,
  2027: DISABILITY_RULES_2027,
};

/** Default (current tax year: 2027) employee statutory disability / PFML rules. */
export const DISABILITY_RULES: Record<string, DisabilityRule> = DISABILITY_RULES_2027;

export function normalizeSutaRate(value: unknown, fallback = TEXAS_NEW_EMPLOYER_SUTA_RATE): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(10, Math.max(0, Math.round(parsed * 100) / 100));
}

export function sutaRuleFor(
  state: string,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): SutaStateRule {
  const code = state.trim().toUpperCase();
  const year = resolveTaxYear(taxYear);
  if (SUTA_RULES_BY_YEAR[year][code]) return SUTA_RULES_BY_YEAR[year][code];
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
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): SutaEstimate {
  const rule = sutaRuleFor(state, taxYear);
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
export function estimateTexasSuta(
  employees: SutaEmployeeInput[],
  ratePercent: number,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): SutaEstimate {
  return estimateSuta(employees, ratePercent, "TX", taxYear);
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
  taxYear?: number;
  payDate?: string;
}): { sdi: number; pfml: number; total: number } {
  if (input.workerType === "1099") return { sdi: 0, pfml: 0, total: 0 };
  const year = resolveTaxYear({ taxYear: input.taxYear, payDate: input.payDate });
  const rule = DISABILITY_RULES_BY_YEAR[year][input.state.trim().toUpperCase()];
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
