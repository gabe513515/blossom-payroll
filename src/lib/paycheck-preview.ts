import { roundMoney } from "./labor";
import { periodsPerYear } from "./pay-schedule";
import { estimateTexasSuta, TEXAS_NEW_EMPLOYER_SUTA_RATE } from "./suta";
import {
  calculateEmployerFuta,
  calculatePayrollTax,
  SOCIAL_SECURITY_RATE,
  resolveTaxYear,
  socialSecurityWageBaseForYear,
  type SupportedTaxYear,
  MEDICARE_RATE,
} from "./tax";
import type { PayFrequency } from "./types";

/**
 * Public paycheck preview for /calculator. Defaults to 2027 and uses the same tax functions as live payroll
 * (calculatePayrollTax, calculateEmployerFuta, estimateTexasSuta), with a standard W-4 and no
 * pre-tax deductions, so the numbers match what Blossom Payroll would put on a pay stub.
 */

export type PreviewPayType = "hourly" | "salary";

export type PreviewFilingStatus = "single" | "married" | "head_of_household";

export type PaycheckPreviewInput = {
  payType: PreviewPayType;
  /** Hourly rate, used when payType is "hourly". */
  hourlyRate?: number;
  /** Hours worked in this pay period, used when payType is "hourly". */
  hours?: number;
  /** Annual salary, used when payType is "salary". */
  annualSalary?: number;
  payFrequency: PayFrequency;
  filingStatus: PreviewFilingStatus;
  /** Gross wages already paid this calendar year, for example by a previous provider. */
  priorYtdWages?: number;
  /** Texas unemployment (SUTA) rate as a percent. Defaults to the new-employer rate. */
  sutaRatePercent?: number;
  /** Tax year (2026 or 2027; defaults to 2027). */
  taxYear?: number;
  /** Optional pay date (YYYY-MM-DD); takes precedence over taxYear when set. */
  payDate?: string;
};

export type PaycheckPreview = {
  taxYear: SupportedTaxYear;
  socialSecurityWageBase: number;
  periodsPerYear: number;
  regularHours: number;
  overtimeHours: number;
  hourlyRate: number;
  regularPay: number;
  overtimePay: number;
  grossPay: number;
  federal: number;
  state: number;
  socialSecurity: number;
  medicare: number;
  additionalMedicare: number;
  employeeTaxes: number;
  netPay: number;
  employerSocialSecurity: number;
  employerMedicare: number;
  futa: number;
  suta: number;
  sutaRatePercent: number;
  employerTaxes: number;
  totalEmployerCost: number;
  priorYtdWages: number;
  ytdGross: number;
  ytdFederal: number;
  ytdSocialSecurity: number;
  ytdMedicare: number;
  ytdAdditionalMedicare: number;
  ytdNet: number;
};

function clean(value: number | undefined, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, max);
}

/** Default hours in one pay period for a full-time hourly employee (40 hours a week). */
export function defaultHoursForFrequency(frequency: PayFrequency): number {
  return Math.round((2080 / periodsPerYear(frequency)) * 100) / 100;
}

export function previewPaycheck(input: PaycheckPreviewInput): PaycheckPreview {
  const periods = periodsPerYear(input.payFrequency);
  const prior = roundMoney(clean(input.priorYtdWages, 10_000_000));

  let regularHours = 0;
  let overtimeHours = 0;
  let hourlyRate = 0;
  let regularPay = 0;
  let overtimePay = 0;
  let grossPay = 0;

  if (input.payType === "salary") {
    grossPay = roundMoney(clean(input.annualSalary, 10_000_000) / periods);
    regularPay = grossPay;
  } else {
    hourlyRate = clean(input.hourlyRate, 10_000);
    const hours = clean(input.hours, 1_000);
    // Overtime after 40 hours a week, with period hours assumed to be spread evenly across weeks.
    const weeklyLimit = (2080 / periods) ;
    regularHours = Math.min(hours, weeklyLimit);
    overtimeHours = Math.max(0, hours - weeklyLimit);
    regularPay = roundMoney(regularHours * hourlyRate);
    overtimePay = roundMoney(overtimeHours * hourlyRate * 1.5);
    grossPay = roundMoney(regularPay + overtimePay);
  }

  const taxYear = resolveTaxYear({ taxYear: input.taxYear, payDate: input.payDate });
  const ssWageBase = socialSecurityWageBaseForYear(taxYear);

  const tax = calculatePayrollTax({
    taxableWages: grossPay,
    payFrequency: input.payFrequency,
    filingStatus: input.filingStatus,
    state: "TX",
    ytdSocialSecurityWages: prior,
    ytdMedicareWages: prior,
    taxYear,
  });

  const employeeTaxes = tax.total;
  const netPay = roundMoney(grossPay - employeeTaxes);

  const remainingSs = Math.max(0, ssWageBase - prior);
  const employerSocialSecurity = roundMoney(Math.min(grossPay, remainingSs) * SOCIAL_SECURITY_RATE);
  const employerMedicare = roundMoney(grossPay * MEDICARE_RATE);
  const futa = calculateEmployerFuta(grossPay, prior, "w2", "TX", null, taxYear).futaTax;
  const sutaRate = input.sutaRatePercent ?? TEXAS_NEW_EMPLOYER_SUTA_RATE;
  const suta = estimateTexasSuta([{ employeeId: 1, grossPay, ytdGrossBefore: prior }], sutaRate, taxYear);

  const employerTaxes = roundMoney(employerSocialSecurity + employerMedicare + futa + suta.estimatedTax);

  return {
    taxYear,
    socialSecurityWageBase: ssWageBase,
    periodsPerYear: periods,
    regularHours: Math.round(regularHours * 100) / 100,
    overtimeHours: Math.round(overtimeHours * 100) / 100,
    hourlyRate,
    regularPay,
    overtimePay,
    grossPay,
    federal: tax.federal,
    state: tax.state,
    socialSecurity: tax.socialSecurity,
    medicare: tax.medicare,
    additionalMedicare: tax.additionalMedicare,
    employeeTaxes,
    netPay,
    employerSocialSecurity,
    employerMedicare,
    futa,
    suta: suta.estimatedTax,
    sutaRatePercent: suta.ratePercent,
    employerTaxes,
    totalEmployerCost: roundMoney(grossPay + employerTaxes),
    priorYtdWages: prior,
    ytdGross: roundMoney(prior + grossPay),
    ytdFederal: tax.federal,
    ytdSocialSecurity: tax.socialSecurity,
    ytdMedicare: tax.medicare,
    ytdAdditionalMedicare: tax.additionalMedicare,
    ytdNet: netPay,
  };
}
