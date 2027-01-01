// Per-run federal payroll tax deposit summary (what the employer remits through EFTPS).
// Uses the amounts actually withheld on each stub, plus the employer match, and
// computes Additional Medicare Tax and FUTA accrual from year-to-date wages the
// same way the Form 941 / Form 940 worksheets do.

import { sql } from "./db";
import { roundMoney } from "./labor";
import {
  ADDITIONAL_MEDICARE_RATE,
  ADDITIONAL_MEDICARE_THRESHOLD,
  FUTA_NET_RATE,
  FUTA_WAGE_BASE,
} from "./tax";
import { HttpError } from "./validate";
import { estimateSuta, normalizeSutaRate, type SutaEmployeeInput } from "./suta";

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

export type FederalDepositSummary = {
  runId: number;
  periodStart: string;
  periodEnd: string;
  status: string;
  employeeCount: number;
  federalIncomeTax: number;
  employeeSocialSecurity: number;
  employerSocialSecurity: number;
  employeeMedicare: number;
  additionalMedicare: number;
  employerMedicare: number;
  totalForm941Deposit: number;
  futaAccrual: number;
  stateWithholding: number;
  sutaRatePercent: number;
  sutaTaxableWages: number;
  sutaEstimate: number;
};

type RunRow = { id: number; period_start: string; period_end: string; status: string };
type StubRow = {
  employee_id: number;
  worker_type: string | null;
  prior_ytd_year: number | string | null;
  prior_ytd_gross: string | number | null;
  prior_ytd_ss_wages: string | number | null;
  prior_ytd_futa_wages: string | number | null;
  gross_pay: string | number;
  retirement_employee: string | number;
  federal_withholding: string | number;
  state_withholding: string | number;
  social_security: string | number;
  medicare: string | number;
  additional_medicare?: string | number | null;
};

export async function federalDepositSummary(companyId: number, runId: number): Promise<FederalDepositSummary> {
  const run = (
    await sql<RunRow>(
      "select id, period_start::text as period_start, period_end::text as period_end, status from pay_runs where id = $1 and company_id = $2",
      [runId, companyId],
    )
  )[0];
  if (!run) throw new HttpError(404, "Pay run was not found.");
  const periodEnd = String(run.period_end).slice(0, 10);
  const year = periodEnd.slice(0, 4);

  const stubs = await sql<StubRow>(
    `select s.employee_id, e.worker_type, e.prior_ytd_year, e.prior_ytd_gross, e.prior_ytd_ss_wages, e.prior_ytd_futa_wages,
            s.gross_pay, s.retirement_employee, s.federal_withholding, s.state_withholding, s.social_security, s.medicare, s.additional_medicare
     from pay_stubs s
     join employees e on e.id = s.employee_id
     where s.pay_run_id = $1 and e.company_id = $2`,
    [runId, companyId],
  );

  // Wages from earlier runs in the same calendar year (before this run).
  const prior = await sql<{ employee_id: number; taxable: string | number; gross: string | number }>(
    `select s.employee_id, coalesce(sum(s.gross_pay - s.retirement_employee), 0) as taxable,
            coalesce(sum(s.gross_pay), 0) as gross
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where r.company_id = $1 and r.period_end >= $2 and (r.period_end < $3 or (r.period_end = $3 and r.id < $4))
     group by s.employee_id`,
    [companyId, `${year}-01-01`, periodEnd, runId],
  );
  const priorTaxable = new Map<number, number>();
  const priorGross = new Map<number, number>();
  for (const row of prior) {
    priorTaxable.set(row.employee_id, Math.max(0, num(row.taxable)));
    priorGross.set(row.employee_id, Math.max(0, num(row.gross)));
  }

  let federalIncomeTax = 0;
  let employeeSocialSecurity = 0;
  let employeeMedicare = 0;
  let additionalMedicare = 0;
  let stateWithholding = 0;
  let futaAccrual = 0;
  let employeeCount = 0;
  const sutaInputs: SutaEmployeeInput[] = [];

  for (const stub of stubs) {
    const isContractor = stub.worker_type === "1099";
    stateWithholding += Math.max(0, num(stub.state_withholding));
    if (isContractor) continue;
    employeeCount++;
    const hasPrior = stub.prior_ytd_year != null && Number(stub.prior_ytd_year) === Number(year);
    const gross = Math.max(0, num(stub.gross_pay));
    const taxable = Math.max(0, gross - num(stub.retirement_employee));

    federalIncomeTax += Math.max(0, num(stub.federal_withholding));
    employeeSocialSecurity += Math.max(0, num(stub.social_security));
    employeeMedicare += Math.max(0, num(stub.medicare));

    const beforeMed = (hasPrior ? Math.max(0, num(stub.prior_ytd_gross)) : 0) + (priorTaxable.get(stub.employee_id) ?? 0);
    const afterMed = beforeMed + taxable;
    const addlSlice = Math.max(0, afterMed - Math.max(beforeMed, ADDITIONAL_MEDICARE_THRESHOLD));
    // Runs saved after Additional Medicare withholding was added store the exact amount withheld
    // on the stub, so the deposit worksheet matches the paychecks. Older runs recompute it.
    if (stub.additional_medicare != null && stub.additional_medicare !== "") {
      additionalMedicare += Math.max(0, num(stub.additional_medicare));
    } else {
      additionalMedicare += addlSlice * ADDITIONAL_MEDICARE_RATE;
    }

    const futaBefore = (hasPrior ? Math.max(0, num(stub.prior_ytd_futa_wages)) : 0) + (priorGross.get(stub.employee_id) ?? 0);
    const futaTaxable = Math.max(0, Math.min(gross, FUTA_WAGE_BASE - futaBefore));
    futaAccrual += futaTaxable * FUTA_NET_RATE;
    sutaInputs.push({
      employeeId: stub.employee_id,
      workerType: stub.worker_type,
      grossPay: gross,
      ytdGrossBefore: (hasPrior ? Math.max(0, num(stub.prior_ytd_gross)) : 0) + (priorGross.get(stub.employee_id) ?? 0),
    });
  }

  federalIncomeTax = roundMoney(federalIncomeTax);
  employeeSocialSecurity = roundMoney(employeeSocialSecurity);
  employeeMedicare = roundMoney(employeeMedicare);
  additionalMedicare = roundMoney(additionalMedicare);
  stateWithholding = roundMoney(stateWithholding);
  futaAccrual = roundMoney(futaAccrual);
  const rateRows = await sql<{ suta_rate: string | number | null; tax_state: string; suta_state: string }>(
    "select suta_rate, tax_state, suta_state from companies where id = $1",
    [companyId],
  ).catch(() => []);
  const sutaState = (rateRows[0]?.suta_state || rateRows[0]?.tax_state || "TX").toUpperCase();
  const suta = estimateSuta(
    sutaInputs,
    rateRows[0]?.suta_rate == null ? null : normalizeSutaRate(rateRows[0]?.suta_rate),
    sutaState,
    Number(year),
  );

  // Employer matches the employee's 6.2% Social Security and 1.45% Medicare (not Additional Medicare).
  const employerSocialSecurity = employeeSocialSecurity;
  const employerMedicare = employeeMedicare;
  const totalForm941Deposit = roundMoney(
    federalIncomeTax +
      employeeSocialSecurity +
      employerSocialSecurity +
      employeeMedicare +
      additionalMedicare +
      employerMedicare,
  );

  return {
    runId: run.id,
    periodStart: String(run.period_start).slice(0, 10),
    periodEnd,
    status: run.status,
    employeeCount,
    federalIncomeTax,
    employeeSocialSecurity,
    employerSocialSecurity,
    employeeMedicare,
    additionalMedicare,
    employerMedicare,
    totalForm941Deposit,
    futaAccrual,
    stateWithholding,
    sutaRatePercent: suta.ratePercent,
    sutaTaxableWages: suta.taxableWages,
    sutaEstimate: suta.estimatedTax,
  };
}
