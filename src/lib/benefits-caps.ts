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
