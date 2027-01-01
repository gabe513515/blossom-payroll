import { roundMoney } from "./labor";
import { periodsPerYear } from "./pay-schedule";
import { calculateDisabilityWithholding } from "./suta";
import { calculateLocalIncomeTax, calculateStateIncomeTax } from "./state-tax";
import {
  DEFAULT_TAX_YEAR,
  resolveTaxYear,
  SUPPORTED_TAX_YEARS,
  TAX_YEAR_2027_SOURCES,
  type SupportedTaxYear,
} from "./tax-year";
import type { PayFrequency } from "./types";

export { DEFAULT_TAX_YEAR, resolveTaxYear, SUPPORTED_TAX_YEARS, TAX_YEAR_2027_SOURCES, type SupportedTaxYear };

export const TAX_YEAR: SupportedTaxYear = DEFAULT_TAX_YEAR;
export const SOCIAL_SECURITY_RATE = 0.062;
export const MEDICARE_RATE = 0.0145;
export const ADDITIONAL_MEDICARE_RATE = 0.009;
export const ADDITIONAL_MEDICARE_THRESHOLD = 200_000;
export const FUTA_WAGE_BASE = 7_000;
export const FUTA_NET_RATE = 0.006;

export type FederalTaxTable = {
  year: SupportedTaxYear;
  socialSecurityWageBase: number;
  standardDeduction: {
    single: number;
    married: number;
    head_of_household: number;
  };
  brackets: {
    single: Array<[number, number]>;
    married: Array<[number, number]>;
    head_of_household: Array<[number, number]>;
  };
  supplementalRate: number;
  supplementalHighRate: number;
  supplementalHighThreshold: number;
  sources: {
    inflationAdjustments: string;
    pub15t: string;
    ssaWageBase: string;
  };
};

export const FEDERAL_TAX_TABLES: Record<SupportedTaxYear, FederalTaxTable> = {
  // 2026 IRS Rev. Proc. 2025-32 / Pub. 15-T (2026) & SSA 2026 COLA Fact Sheet — preserved unchanged
  2026: {
    year: 2026,
    socialSecurityWageBase: 184_500,
    standardDeduction: {
      single: 16_100,
      married: 32_200,
      head_of_household: 24_150,
    },
    brackets: {
      married: [
        [24_800, 0.1],
        [100_800, 0.12],
        [211_400, 0.22],
        [403_550, 0.24],
        [512_450, 0.32],
        [768_700, 0.35],
        [Infinity, 0.37],
      ],
      head_of_household: [
        [17_700, 0.1],
        [67_450, 0.12],
        [105_700, 0.22],
        [201_750, 0.24],
        [256_200, 0.32],
        [640_600, 0.35],
        [Infinity, 0.37],
      ],
      single: [
        [12_400, 0.1],
        [50_400, 0.12],
        [105_700, 0.22],
        [201_775, 0.24],
        [256_225, 0.32],
        [640_600, 0.35],
        [Infinity, 0.37],
      ],
    },
    supplementalRate: 0.22,
    supplementalHighRate: 0.37,
    supplementalHighThreshold: 1_000_000,
    sources: {
      inflationAdjustments: "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf",
      pub15t: "https://www.irs.gov/publications/p15t",
      ssaWageBase: "https://www.ssa.gov/news/en/cola/factsheets/2026.html",
    },
  },
  // 2027 IRS IR-2026-133 / Rev. Proc. 2026-35 / Pub. 15-T (2027) & SSA 2027 COLA Fact Sheet
  2027: {
    year: 2027,
    socialSecurityWageBase: 192_300,
    standardDeduction: {
      single: 16_600,
      married: 33_200,
      head_of_household: 24_925,
    },
    brackets: {
      married: [
        [25_600, 0.1],
        [104_050, 0.12],
        [218_250, 0.22],
        [416_650, 0.24],
        [529_100, 0.32],
        [793_650, 0.35],
        [Infinity, 0.37],
      ],
      head_of_household: [
        [18_250, 0.1],
        [69_650, 0.12],
        [109_100, 0.22],
        [208_300, 0.24],
        [264_550, 0.32],
        [661_350, 0.35],
        [Infinity, 0.37],
      ],
      single: [
        [12_800, 0.1],
        [52_025, 0.12],
        [109_125, 0.22],
        [208_325, 0.24],
        [264_550, 0.32],
        [661_375, 0.35],
        [Infinity, 0.37],
      ],
    },
    supplementalRate: 0.22,
    supplementalHighRate: 0.37,
    supplementalHighThreshold: 1_000_000,
    sources: {
      inflationAdjustments: TAX_YEAR_2027_SOURCES.federalInflationAdjustments,
      pub15t: TAX_YEAR_2027_SOURCES.pub15t2027,
      ssaWageBase: TAX_YEAR_2027_SOURCES.ssaWageBase2027,
    },
  },
};

export const SOCIAL_SECURITY_WAGE_BASE = FEDERAL_TAX_TABLES[TAX_YEAR].socialSecurityWageBase;

export function federalTaxTableForYear(
  input?: { taxYear?: number | null; payDate?: string | null } | number | string | null,
): FederalTaxTable {
  return FEDERAL_TAX_TABLES[resolveTaxYear(input)];
}

export function socialSecurityWageBaseForYear(
  input?: { taxYear?: number | null; payDate?: string | null } | number | string | null,
): number {
  return federalTaxTableForYear(input).socialSecurityWageBase;
}

/** DOL credit-reduction add-on when a state has an outstanding Title XII loan. Preserved for 2026 runs. */
export const FUTA_CREDIT_REDUCTION_2026: Record<string, number> = {
  CA: 0.012,
  NY: 0.012,
};

/**
 * PENDING: DOL announces final 2027 FUTA credit-reduction states after Nov. 10, 2027.
 * Source: https://www.irs.gov/businesses/small-businesses-self-employed/futa-credit-reduction
 * Carrying forward 2026 values until DOL publishes the 2027 determination.
 */
export const FUTA_CREDIT_REDUCTION_2027: Record<string, number> = {
  ...FUTA_CREDIT_REDUCTION_2026,
};

export const FUTA_CREDIT_REDUCTION_BY_YEAR: Record<SupportedTaxYear, Record<string, number>> = {
  2026: FUTA_CREDIT_REDUCTION_2026,
  2027: FUTA_CREDIT_REDUCTION_2027,
};

export type TaxInput = {
  taxableWages: number;
  payFrequency: PayFrequency;
  /** Optional tax year (e.g. 2026 or 2027). When payDate is also set, payDate takes precedence. */
  taxYear?: number;
  /** Optional check/pay date (YYYY-MM-DD). Determines the applicable tax year under IRS constructive receipt rules. */
  payDate?: string;
  /** Medicare wages paid earlier in the same calendar year (before this paycheck). */
  ytdMedicareWages?: number;
  workerType?: "w2" | "1099";
  filingStatus?: string;
  extraWithholding?: number;
  state?: string;
  locality?: string;
  ytdSocialSecurityWages?: number;
  ytdStateWages?: number;
  federalOverride?: number | null;
  stateOverride?: number | null;
  socialSecurityOverride?: number | null;
  medicareOverride?: number | null;
  legacyRate?: number;
  multipleJobs?: boolean;
  dependentsAmount?: number;
  otherIncome?: number;
  deductions?: number;
  exempt?: boolean;
};

export type TaxBreakdown = {
  federal: number;
  state: number;
  socialSecurity: number;
  medicare: number;
  /** 0.9% Additional Medicare Tax on Medicare wages above $200,000 year to date. */
  additionalMedicare: number;
  local?: number;
  sdi?: number;
  pfml?: number;
  total: number;
  engine?: "blossom" | "check";
};

/** Kept for callers that still display a headline rate; withholding uses progressive brackets. */
export const STATE_RATES: Record<string, number> = {
  AL: 0.05, AK: 0, AZ: 0.025, AR: 0.039, CA: 0.06, CO: 0.044, CT: 0.05, DE: 0.052,
  DC: 0.06, FL: 0, GA: 0.0519, HI: 0.07, ID: 0.05695, IL: 0.0495, IN: 0.03, IA: 0.038,
  KS: 0.052, KY: 0.035, LA: 0.03, ME: 0.058, MD: 0.0475, MA: 0.05, MI: 0.0425, MN: 0.068,
  MS: 0.044, MO: 0.047, MT: 0.059, NE: 0.052, NV: 0, NH: 0, NJ: 0.055, NM: 0.049,
  NY: 0.06, NC: 0.0399, ND: 0.0195, OH: 0.0275, OK: 0.0475, OR: 0.08, PA: 0.0307,
  RI: 0.0475, SC: 0.062, SD: 0, TN: 0, TX: 0, UT: 0.0455, VT: 0.066, VA: 0.0575,
  WA: 0, WV: 0.0482, WI: 0.053, WY: 0,
};

export function calculatePayrollTax(input: TaxInput): TaxBreakdown {
  if (input.workerType === "1099") {
    return {
      federal: 0,
      state: 0,
      socialSecurity: 0,
      medicare: 0,
      additionalMedicare: 0,
      total: 0,
    };
  }

  const taxYear = resolveTaxYear({ taxYear: input.taxYear, payDate: input.payDate });
  const table = FEDERAL_TAX_TABLES[taxYear];

  const wages = Math.max(0, input.taxableWages);
  const periods = periodsPerYear(input.payFrequency);
  const filingStatus = input.multipleJobs ? "single" : input.filingStatus;
  const annual = wages * periods + Math.max(0, input.otherIncome ?? 0);
  const standardDeduction = filingDeduction(filingStatus, taxYear) + Math.max(0, input.deductions ?? 0);
  const taxableAnnual = Math.max(0, annual - standardDeduction);
  const federalAnnual = Math.max(
    0,
    federalIncomeTax(taxableAnnual, filingStatus, taxYear) - Math.max(0, input.dependentsAmount ?? 0),
  );
  let federal = input.exempt ? 0 : roundMoney(federalAnnual / periods + (input.extraWithholding ?? 0));
  if (input.legacyRate && input.legacyRate > 0 && input.federalOverride == null) {
    federal = roundMoney(wages * Math.min(input.legacyRate, 0.37));
  }
  if (input.federalOverride != null) federal = roundMoney(Math.max(0, input.federalOverride));

  const stateCode = (input.state ?? "").trim().toUpperCase();
  let state = stateCode
    ? calculateStateIncomeTax({
        state: stateCode,
        annualWages: wages * periods,
        filingStatus,
        periods,
        taxYear,
      })
    : 0;
  if (input.stateOverride != null) state = roundMoney(Math.max(0, input.stateOverride));
  const local = calculateLocalIncomeTax({
    locality: input.locality ?? "",
    annualWages: wages * periods,
    filingStatus,
    periods,
    stateTaxAnnual: state * periods,
  });
  const disability = calculateDisabilityWithholding({
    state: stateCode,
    wages,
    ytdWages: input.ytdStateWages ?? input.ytdSocialSecurityWages ?? 0,
    workerType: input.workerType,
    taxYear,
  });

  const remainingSs = Math.max(0, table.socialSecurityWageBase - Math.max(0, input.ytdSocialSecurityWages ?? 0));
  let socialSecurity = roundMoney(Math.min(wages, remainingSs) * SOCIAL_SECURITY_RATE);
  if (input.socialSecurityOverride != null) socialSecurity = roundMoney(Math.max(0, input.socialSecurityOverride));

  let medicare = roundMoney(wages * MEDICARE_RATE);
  if (input.medicareOverride != null) medicare = roundMoney(Math.max(0, input.medicareOverride));

  // Employers must withhold 0.9% Additional Medicare Tax once an employee's calendar-year
  // Medicare wages pass $200,000, regardless of filing status. Only the portion of this
  // paycheck above the threshold is taxed.
  const medicareBefore = Math.max(0, input.ytdMedicareWages ?? 0);
  const medicareAfter = medicareBefore + wages;
  const additionalMedicare = roundMoney(
    Math.max(0, medicareAfter - Math.max(medicareBefore, ADDITIONAL_MEDICARE_THRESHOLD)) * ADDITIONAL_MEDICARE_RATE,
  );

  return {
    federal,
    state,
    socialSecurity,
    medicare,
    additionalMedicare,
    local,
    sdi: disability.sdi,
    pfml: disability.pfml,
    total: roundMoney(federal + state + local + disability.sdi + disability.pfml + socialSecurity + medicare + additionalMedicare),
    engine: (process.env.CHECK_API_KEY?.trim() ?? "") !== "" ? "check" : "blossom",
  };
}

export function futaRateForState(
  state?: string,
  override?: number | null,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): number {
  if (override != null && Number.isFinite(override) && override >= 0) return override;
  const year = resolveTaxYear(taxYear);
  const extra = FUTA_CREDIT_REDUCTION_BY_YEAR[year][(state ?? "").trim().toUpperCase()] ?? 0;
  return FUTA_NET_RATE + extra;
}

export function calculateEmployerFuta(
  wages: number,
  ytdFutaWages: number,
  workerType?: "w2" | "1099",
  state?: string,
  creditReduction?: number | null,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): { taxableWages: number; futaTax: number; rate: number } {
  if (workerType === "1099") return { taxableWages: 0, futaTax: 0, rate: 0 };
  const cleanWages = Math.max(0, wages);
  const remaining = Math.max(0, FUTA_WAGE_BASE - Math.max(0, ytdFutaWages));
  const taxableWages = roundMoney(Math.min(cleanWages, remaining));
  const rate = futaRateForState(state, creditReduction, taxYear);
  return {
    taxableWages,
    futaTax: roundMoney(taxableWages * rate),
    rate,
  };
}

function normalizedFilingStatus(status: string | undefined): "single" | "married" | "head_of_household" {
  if (status === "married") return "married";
  if (status === "head_of_household") return "head_of_household";
  return "single";
}

function filingDeduction(status: string | undefined, taxYear: SupportedTaxYear): number {
  const filing = normalizedFilingStatus(status);
  return FEDERAL_TAX_TABLES[taxYear].standardDeduction[filing];
}

function federalIncomeTax(annual: number, status: string | undefined, taxYear: SupportedTaxYear): number {
  const filing = normalizedFilingStatus(status);
  const brackets = FEDERAL_TAX_TABLES[taxYear].brackets[filing];
  let tax = 0;
  let previous = 0;
  for (const [limit, rate] of brackets) {
    const slice = Math.min(annual, limit) - previous;
    if (slice > 0) tax += slice * rate;
    if (annual <= limit) break;
    previous = limit;
  }
  return tax;
}
