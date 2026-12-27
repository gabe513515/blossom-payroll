import { roundMoney } from "./labor";

export const IRS_LIMITS_2026 = {
  elective401k: 24_500,
  catchUp401k: 8_000,
  hsaSelf: 4_400,
  hsaFamily: 8_750,
  fsaHealth: 3_400,
  dependentCare: 7_500,
};

export function capElectiveDeferral(amount: number, ytd: number, age = 40): number {
  const limit = IRS_LIMITS_2026.elective401k + (age >= 50 ? IRS_LIMITS_2026.catchUp401k : 0);
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, limit - ytd))));
}

export function capHsa(amount: number, ytd: number, family: boolean): number {
  const limit = family ? IRS_LIMITS_2026.hsaFamily : IRS_LIMITS_2026.hsaSelf;
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, limit - ytd))));
}

export function capFsa(amount: number, ytd: number): number {
  return roundMoney(Math.max(0, Math.min(amount, Math.max(0, IRS_LIMITS_2026.fsaHealth - ytd))));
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
  const s125 = roundMoney(
    Math.max(0, input.section125Medical ?? 0) +
      Math.max(0, input.section125Dental ?? 0) +
      Math.max(0, input.section125Vision ?? 0),
  );

  // HSA combined employee + employer capped at 2026 IRS self/family limit
  const ytdHsa = Math.max(0, input.ytdHsa ?? 0);
  const hsaEmployeeCapped = capHsa(Math.max(0, input.hsaEmployee ?? 0), ytdHsa, Boolean(input.familyHsa));
  const hsaEmployerCapped = capHsa(
    Math.max(0, input.hsaEmployer ?? 0),
    ytdHsa + hsaEmployeeCapped,
    Boolean(input.familyHsa),
  );

  const fsaCapped = capFsa(Math.max(0, input.fsaEmployee ?? 0), Math.max(0, input.ytdFsa ?? 0));

  // Combined 401(k) pre-tax + Roth 401(k) capped at 2026 IRS elective deferral + age 50+ catch-up
  const ytd401k = Math.max(0, input.ytd401k ?? 0);
  const pretax401kCapped = capElectiveDeferral(Math.max(0, input.pretax401k ?? 0), ytd401k, age);
  const roth401kCapped = capElectiveDeferral(
    Math.max(0, input.roth401k ?? 0),
    ytd401k + pretax401kCapped,
    age,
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
