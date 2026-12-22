import { roundMoney } from "./labor";

export const SOCIAL_SECURITY_RATE = 0.062;
export const MEDICARE_RATE = 0.0145;
export const SOCIAL_SECURITY_WAGE_BASE = 176_100;

export type TaxInput = {
  taxableWages: number;
  payFrequency: "weekly" | "biweekly";
  filingStatus?: string;
  extraWithholding?: number;
  state?: string;
  ytdSocialSecurityWages?: number;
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
  total: number;
};

const STATE_RATES: Record<string, number> = {
  AL: 0.05, AK: 0, AZ: 0.025, AR: 0.044, CA: 0.06, CO: 0.044, CT: 0.05, DE: 0.052,
  DC: 0.06, FL: 0, GA: 0.0539, HI: 0.07, ID: 0.058, IL: 0.0495, IN: 0.03, IA: 0.038,
  KS: 0.052, KY: 0.04, LA: 0.03, ME: 0.058, MD: 0.0475, MA: 0.05, MI: 0.0425, MN: 0.068,
  MS: 0.047, MO: 0.047, MT: 0.059, NE: 0.052, NV: 0, NH: 0, NJ: 0.055, NM: 0.049,
  NY: 0.06, NC: 0.0425, ND: 0.0195, OH: 0.035, OK: 0.0475, OR: 0.08, PA: 0.0307,
  RI: 0.0475, SC: 0.062, SD: 0, TN: 0, TX: 0, UT: 0.0455, VT: 0.066, VA: 0.0575,
  WA: 0, WV: 0.0482, WI: 0.053, WY: 0,
};

export function calculatePayrollTax(input: TaxInput): TaxBreakdown {
  const wages = Math.max(0, input.taxableWages);
  const periods = input.payFrequency === "weekly" ? 52 : 26;
  const filingStatus = input.multipleJobs ? "single" : input.filingStatus;
  const annual = wages * periods + Math.max(0, input.otherIncome ?? 0);
  const standardDeduction = filingDeduction(filingStatus) + Math.max(0, input.deductions ?? 0);
  const taxableAnnual = Math.max(0, annual - standardDeduction);
  const federalAnnual = Math.max(0, federalIncomeTax(taxableAnnual, filingStatus) - Math.max(0, input.dependentsAmount ?? 0));
  let federal = input.exempt ? 0 : roundMoney(federalAnnual / periods + (input.extraWithholding ?? 0));
  if (input.legacyRate && input.legacyRate > 0 && input.federalOverride == null) {
    federal = roundMoney(wages * Math.min(input.legacyRate, 0.37));
  }
  if (input.federalOverride != null) federal = roundMoney(Math.max(0, input.federalOverride));

  const stateCode = (input.state ?? "").trim().toUpperCase();
  const stateRate = stateCode ? (STATE_RATES[stateCode] ?? 0.04) : 0;
  let state = roundMoney(wages * stateRate);
  if (input.stateOverride != null) state = roundMoney(Math.max(0, input.stateOverride));

  const remainingSs = Math.max(0, SOCIAL_SECURITY_WAGE_BASE - (input.ytdSocialSecurityWages ?? 0));
  let socialSecurity = roundMoney(Math.min(wages, remainingSs) * SOCIAL_SECURITY_RATE);
  if (input.socialSecurityOverride != null) socialSecurity = roundMoney(Math.max(0, input.socialSecurityOverride));

  let medicare = roundMoney(wages * MEDICARE_RATE);
  if (input.medicareOverride != null) medicare = roundMoney(Math.max(0, input.medicareOverride));

  return {
    federal,
    state,
    socialSecurity,
    medicare,
    total: roundMoney(federal + state + socialSecurity + medicare),
  };
}

function normalizedFilingStatus(status: string | undefined): string {
  if (status === "married_higher") return "single";
  return status ?? "single";
}

function filingDeduction(status: string | undefined): number {
  const filing = normalizedFilingStatus(status);
  if (filing === "married") return 30_000;
  if (filing === "head_of_household") return 22_500;
  return 15_000;
}

function federalIncomeTax(annual: number, status: string | undefined): number {
  const filing = normalizedFilingStatus(status);
  const brackets =
    filing === "married"
      ? [
          [23_850, 0.1],
          [96_950, 0.12],
          [206_700, 0.22],
          [394_600, 0.24],
          [501_050, 0.32],
          [751_600, 0.35],
          [Infinity, 0.37],
        ]
      : [
          [11_925, 0.1],
          [48_475, 0.12],
          [103_350, 0.22],
          [197_300, 0.24],
          [250_525, 0.32],
          [626_350, 0.35],
          [Infinity, 0.37],
        ];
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
