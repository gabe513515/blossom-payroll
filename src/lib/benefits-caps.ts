import { roundMoney } from "./labor";
import { resolveTaxYear, type SupportedTaxYear } from "./tax-year";

export type IrsBenefitLimits = {
  elective401k: number;
  catchUp401k: number;
  /** SECURE 2.0 enhanced catch-up for employees aged 60, 61, 62, or 63. */
  superCatchUp401k: number;
  hsaSelf: number;
  hsaFamily: number;
  fsaHealth: number;
  dependentCare: number;
};

/** 2026 IRS retirement, HSA, and FSA limits (Notice 2025-67, Rev. Proc. 2025-19, Rev. Proc. 2025-32). */
export const IRS_LIMITS_2026: IrsBenefitLimits = {
  elective401k: 24_500,
  catchUp401k: 8_000,
  superCatchUp401k: 11_250,
  hsaSelf: 4_400,
  hsaFamily: 8_750,
  fsaHealth: 3_400,
  dependentCare: 7_500,
};

/**
 * 2027 IRS retirement, HSA, and FSA limits:
 * - 401(k) elective deferral ($25,500), age 50+ catch-up ($8,500), age 60-63 catch-up ($11,750):
 *   IRS Notice 2026-66 (https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500)
 * - HSA self-only ($4,500) and family ($9,000):
 *   IRS Rev. Proc. 2026-24, IRB 2026-25 (https://www.irs.gov/irb/2026-25_IRB)
 * - Health FSA ($3,500):
 *   IRS IR-2026-133 / Rev. Proc. 2026-35 (https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2027-taxpayers-continue-to-benefit-from-the-working-families-tax-cuts)
 * - Dependent Care FSA ($7,500): statutory limit under IRC § 129 (not indexed for inflation).
 */
export const IRS_LIMITS_2027: IrsBenefitLimits = {
  elective401k: 25_500,
  catchUp401k: 8_500,
  superCatchUp401k: 11_750,
  hsaSelf: 4_500,
  hsaFamily: 9_000,
  fsaHealth: 3_500,
  dependentCare: 7_500,
};

export const IRS_LIMITS_BY_YEAR: Record<SupportedTaxYear, IrsBenefitLimits> = {
  2026: IRS_LIMITS_2026,
  2027: IRS_LIMITS_2027,
};

export function irsLimitsForYear(taxYear?: number | string | { taxYear?: number; payDate?: string }): IrsBenefitLimits {
  return IRS_LIMITS_BY_YEAR[resolveTaxYear(taxYear)];
}

export function capElectiveDeferral(
  amount: number,
  ytd: number,
  age = 40,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): number {
  const limits = irsLimitsForYear(taxYear);
  const catchUp =
    age >= 60 && age <= 63
      ? limits.superCatchUp401k
      : age >= 50
        ? limits.catchUp401k
        : 0;
  const limit = limits.elective401k + catchUp;
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, limit - ytd))));
}

export function capHsa(
  amount: number,
  ytd: number,
  family: boolean,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): number {
  const limits = irsLimitsForYear(taxYear);
  const limit = family ? limits.hsaFamily : limits.hsaSelf;
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, limit - ytd))));
}

export function capFsa(
  amount: number,
  ytd: number,
  taxYear?: number | string | { taxYear?: number; payDate?: string },
): number {
  const limits = irsLimitsForYear(taxYear);
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, limits.fsaHealth - ytd))));
}

export function employerMatch(employeeDeferral: number, eligibleWages: number, matchPercent: number, matchCapPercent = 0.03): number {
  const matchBase = Math.min(employeeDeferral, eligibleWages * matchCapPercent);
  return roundMoney(Math.max(0, matchBase * (matchPercent > 1 ? matchPercent / 100 : matchPercent) / Math.max(matchCapPercent, 0.0001) * matchCapPercent));
}

export function section125Pretax(gross: number, elections: Array<{ pretax: boolean; amount: number }>): { pretax: number; posttax: number } {
  let pretax = 0;
  let posttax = 0;
  for (const election of elections) {
    if (election.pretax) pretax += Math.max(0, election.amount);
    else posttax += Math.max(0, election.amount);
  }
  pretax = roundMoney(Math.min(Math.max(0, gross), pretax));
  return { pretax, posttax: roundMoney(posttax) };
}

export function contributionExport401k(rows: Array<{ employeeName: string; employee: number; employer: number }>): string {
  const header = "Employee,Employee deferral,Employer match";
  return [header, ...rows.map((row) => `${row.employeeName},${row.employee.toFixed(2)},${row.employer.toFixed(2)}`)].join("\n");
}

export type PayrollBenefitInput = {
  grossWages: number;
  age?: number;
  familyHsa?: boolean;
  taxYear?: number;
  payDate?: string;
  section125Medical?: number;
  section125Dental?: number;
  section125Vision?: number;
  employerHealthContribution?: number;
  hsaEmployee?: number;
  hsaEmployer?: number;
  ytdHsa?: number;
  fsaEmployee?: number;
  ytdFsa?: number;
  pretax401k?: number;
  roth401k?: number;
  ytd401k?: number;
  employerMatchPercent?: number;
  employerMatchCapPercent?: number;
};

export type W2Box12Entry = {
  code: "DD" | "D" | "AA" | "W";
  label: string;
  amount: number;
};

export type PayrollBenefitResult = {
  section125Total: number;
  hsaEmployeeCapped: number;
  hsaEmployerCapped: number;
  fsaCapped: number;
  pretax401kCapped: number;
  roth401kCapped: number;
  employer401kMatch: number;
  totalPretaxDeductions: number;
  totalPosttaxDeductions: number;
  federalTaxableWages: number;
  ficaTaxableWages: number;
  w2Box12: W2Box12Entry[];
};

export function calculatePayrollBenefits(input: PayrollBenefitInput): PayrollBenefitResult {
  const gross = Math.max(0, input.grossWages);
  const age = input.age ?? 40;
  const year = resolveTaxYear({ taxYear: input.taxYear, payDate: input.payDate });
  const s125 = roundMoney(
    Math.max(0, input.section125Medical ?? 0) +
      Math.max(0, input.section125Dental ?? 0) +
      Math.max(0, input.section125Vision ?? 0),
  );

  // HSA combined employee + employer capped at applicable tax year IRS self/family limit
  const ytdHsa = Math.max(0, input.ytdHsa ?? 0);
  const hsaEmployeeCapped = capHsa(Math.max(0, input.hsaEmployee ?? 0), ytdHsa, Boolean(input.familyHsa), year);
  const hsaEmployerCapped = capHsa(
    Math.max(0, input.hsaEmployer ?? 0),
    ytdHsa + hsaEmployeeCapped,
    Boolean(input.familyHsa),
    year,
  );

  const fsaCapped = capFsa(Math.max(0, input.fsaEmployee ?? 0), Math.max(0, input.ytdFsa ?? 0), year);

  // Combined 401(k) pre-tax + Roth 401(k) capped at applicable tax year IRS elective deferral + catch-up
  const ytd401k = Math.max(0, input.ytd401k ?? 0);
  const pretax401kCapped = capElectiveDeferral(Math.max(0, input.pretax401k ?? 0), ytd401k, age, year);
  const roth401kCapped = capElectiveDeferral(
    Math.max(0, input.roth401k ?? 0),
    ytd401k + pretax401kCapped,
    age,
    year,
  );

  const totalElective = roundMoney(pretax401kCapped + roth401kCapped);
  const employer401kMatch =
    (input.employerMatchPercent ?? 0) > 0
      ? employerMatch(
          totalElective,
          gross,
          input.employerMatchPercent ?? 0,
          input.employerMatchCapPercent ?? 0.03,
        )
      : 0;

  // Section 125, HSA, and FSA reduce both Federal income tax and FICA wages.
  // Pre-tax 401(k) reduces Federal income tax wages, NOT FICA wages.
  const ficaExemptPretax = roundMoney(Math.min(gross, s125 + hsaEmployeeCapped + fsaCapped));
  const totalPretaxDeductions = roundMoney(Math.min(gross, ficaExemptPretax + pretax401kCapped));
  const totalPosttaxDeductions = roth401kCapped;

  const federalTaxableWages = roundMoney(Math.max(0, gross - totalPretaxDeductions));
  const ficaTaxableWages = roundMoney(Math.max(0, gross - ficaExemptPretax));

  const w2Box12: W2Box12Entry[] = [];
  const totalHealthCost = roundMoney(s125 + Math.max(0, input.employerHealthContribution ?? 0));
  if (totalHealthCost > 0) {
    w2Box12.push({ code: "DD", label: "Cost of employer-sponsored health coverage", amount: totalHealthCost });
  }
  if (pretax401kCapped > 0) {
    w2Box12.push({ code: "D", label: "Elective deferrals to section 401(k)", amount: pretax401kCapped });
  }
  if (roth401kCapped > 0) {
    w2Box12.push({ code: "AA", label: "Designated Roth contributions under 401(k)", amount: roth401kCapped });
  }
  const totalHsa = roundMoney(hsaEmployeeCapped + hsaEmployerCapped);
  if (totalHsa > 0) {
    w2Box12.push({ code: "W", label: "Employer & Section 125 HSA contributions", amount: totalHsa });
  }

  return {
    section125Total: s125,
    hsaEmployeeCapped,
    hsaEmployerCapped,
    fsaCapped,
    pretax401kCapped,
    roth401kCapped,
    employer401kMatch,
    totalPretaxDeductions,
    totalPosttaxDeductions,
    federalTaxableWages,
    ficaTaxableWages,
    w2Box12,
  };
}
