import { listContractorW9, W9_CLASSIFICATION_LABELS, type ContractorW9View } from "./contractor-w9";
import { csvCell } from "./csv";
import { businessToday } from "./dates";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { listEmployees } from "./queries";
import {
  ADDITIONAL_MEDICARE_RATE,
  ADDITIONAL_MEDICARE_THRESHOLD,
  FUTA_NET_RATE,
  FUTA_WAGE_BASE,
  MEDICARE_RATE,
  SOCIAL_SECURITY_RATE,
  socialSecurityWageBaseForYear,
} from "./tax";

export const CONTRACTOR_1099_THRESHOLD = 600;

export type W2ChecklistRow = {
  employeeId: number;
  employeeName: string;
  missingAddress: boolean;
  missingSsn: boolean;
  missingW4: boolean;
  missingDirectDeposit: boolean;
};

export type Contractor1099Row = {
  employeeId: number;
  contractorName: string;
  email: string;
  year: number;
  blossomPaid: number;
  priorYtdPaid: number;
  totalPaid: number;
  requires1099Nec: boolean;
  missingAddress: boolean;
  missingTin: boolean;
};

export type Form941Worksheet = {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  periodStart: string;
  periodEnd: string;
  socialSecurityWageBase: number;
  employeeCount: number;
  wagesTipsOtherComp: number;
  federalIncomeTaxWithheld: number;
  taxableSocialSecurityWages: number;
  socialSecurityTax: number;
  taxableMedicareWages: number;
  medicareTax: number;
  additionalMedicareWages: number;
  additionalMedicareTax: number;
  totalSocialSecurityAndMedicareTaxes: number;
  totalTaxLiability: number;
  disclaimer: string;
};

export type Form940EmployeeRow = {
  employeeId: number;
  employeeName: string;
  priorYtdFutaWages: number;
  blossomWages: number;
  totalPayments: number;
  excessOverFutaCap: number;
  futaTaxableWages: number;
  blossomPeriodFutaTaxableWages: number;
  netFutaTax: number;
  blossomPeriodFutaTax: number;
};

export type Form940Worksheet = {
  year: number;
  futaWageBase: number;
  futaNetRate: number;
  employeeCount: number;
  totalPayments: number;
  paymentsExemptOrExcess: number;
  totalFutaTaxableWages: number;
  blossomPeriodFutaTaxableWages: number;
  netFutaTax: number;
  blossomPeriodFutaTax: number;
  employees: Form940EmployeeRow[];
  disclaimer: string;
};

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

export function quarterDateBounds(year: number, quarter: 1 | 2 | 3 | 4): { start: string; endExclusive: string; endInclusive: string } {
  if (quarter === 1) return { start: `${year}-01-01`, endExclusive: `${year}-04-01`, endInclusive: `${year}-03-31` };
  if (quarter === 2) return { start: `${year}-04-01`, endExclusive: `${year}-07-01`, endInclusive: `${year}-06-30` };
  if (quarter === 3) return { start: `${year}-07-01`, endExclusive: `${year}-10-01`, endInclusive: `${year}-09-30` };
  return { start: `${year}-10-01`, endExclusive: `${year + 1}-01-01`, endInclusive: `${year}-12-31` };
}

export async function w2ReadinessChecklist(companyId: number, year = businessToday().slice(0, 4)): Promise<W2ChecklistRow[]> {
  const yearNum = Number(year);
  const [employees, rows, paidRows] = await Promise.all([
    listEmployees(companyId),
    sql<{
      employee_id: number;
      address_line1: string;
      city: string;
      state: string;
      postal_code: string;
      i9_ssn_last4: string;
      w4_filing_status: string;
      bank_account_last4: string;
    }>(
      `select e.id as employee_id, o.address_line1, o.city, o.state, o.postal_code, o.i9_ssn_last4, o.w4_filing_status,
              coalesce(nullif(o.bank_account_last4, ''), e.bank_last4) as bank_account_last4
       from employees e
       left join employee_onboarding o on o.employee_id = e.id
       where e.company_id = $1 and coalesce(e.worker_type, 'w2') = 'w2'`,
      [companyId],
    ),
    sql<{ employee_id: number }>(
      `select distinct s.employee_id
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where r.company_id = $1 and r.period_end >= $2 and r.period_end < $3`,
      [companyId, `${year}-01-01`, `${yearNum + 1}-01-01`],
    ),
  ]);
  const byId = new Map(rows.map((row) => [row.employee_id, row]));
  const paidIds = new Set(paidRows.map((row) => row.employee_id));
  return employees
    .filter(
      (employee) =>
        employee.workerType !== "1099" &&
        ((employee.status !== "inactive" && employee.status !== "terminated") ||
          paidIds.has(employee.id) ||
          (employee.priorYtdYear === yearNum && (employee.priorYtdGross ?? 0) > 0)),
    )
    .map((employee) => {
      const row = byId.get(employee.id);
      return {
        employeeId: employee.id,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        missingAddress: !row?.address_line1 || !row.city || !row.state || !row.postal_code,
        missingSsn: !row?.i9_ssn_last4,
        missingW4: !row?.w4_filing_status,
        missingDirectDeposit: !row?.bank_account_last4 && !employee.bankAccountLast4,
      };
    });
}

export async function yearEndSummaryCsv(companyId: number, year: string): Promise<string> {
  const yearNum = Number(year);
  const rows = await sql<{
    employee_name: string;
    prior_ytd_year: number | string | null;
    prior_ytd_gross: string | number | null;
    prior_ytd_fed_withholding: string | number | null;
    prior_ytd_state_withholding: string | number | null;
    wages: string | number;
    federal: string | number;
    state: string | number;
    social_security: string | number;
    medicare: string | number;
    net_pay: string | number;
  }>(
    `select e.first_name || ' ' || e.last_name as employee_name,
            e.prior_ytd_year,
            e.prior_ytd_gross,
            e.prior_ytd_fed_withholding,
            e.prior_ytd_state_withholding,
            coalesce(sum(case when r.id is not null then s.gross_pay else 0 end), 0) as wages,
            coalesce(sum(case when r.id is not null then s.federal_withholding else 0 end), 0) as federal,
            coalesce(sum(case when r.id is not null then s.state_withholding else 0 end), 0) as state,
            coalesce(sum(case when r.id is not null then s.social_security else 0 end), 0) as social_security,
            coalesce(sum(case when r.id is not null then s.medicare else 0 end), 0) as medicare,
            coalesce(sum(case when r.id is not null then s.net_pay else 0 end), 0) as net_pay
     from employees e
     left join pay_stubs s on s.employee_id = e.id
     left join pay_runs r on r.id = s.pay_run_id and r.company_id = $1 and r.period_end >= $2 and r.period_end < $3
     where e.company_id = $1 and coalesce(e.worker_type, 'w2') = 'w2'
     group by e.id, e.first_name, e.last_name, e.prior_ytd_year, e.prior_ytd_gross, e.prior_ytd_fed_withholding, e.prior_ytd_state_withholding
     order by e.last_name, e.first_name`,
    [companyId, `${year}-01-01`, `${yearNum + 1}-01-01`],
  );
  const header = [
    "Employee",
    "Year",
    "Wages",
    "Prior YTD Gross",
    "Federal",
    "State",
    "Social Security",
    "Medicare",
    "Net pay",
  ];
  return [
    "Year-end W-2 wage and tax summary your CPA can use for W-2s (excludes 1099 contractors; includes prior YTD when entered). This is not an official IRS Form W-2.",
    header.join(","),
    ...rows.map((row) => {
      const hasPrior = row.prior_ytd_year != null && Number(row.prior_ytd_year) === yearNum;
      const priorGross = hasPrior ? num(row.prior_ytd_gross) : 0;
      const priorFed = hasPrior ? num(row.prior_ytd_fed_withholding) : 0;
      const priorState = hasPrior ? num(row.prior_ytd_state_withholding) : 0;
      const totalWages = roundMoney(num(row.wages) + priorGross);
      const totalFed = roundMoney(num(row.federal) + priorFed);
      const totalState = roundMoney(num(row.state) + priorState);
      return [
        row.employee_name,
        year,
        totalWages.toFixed(2),
        priorGross.toFixed(2),
        totalFed.toFixed(2),
        totalState.toFixed(2),
        num(row.social_security).toFixed(2),
        num(row.medicare).toFixed(2),
        num(row.net_pay).toFixed(2),
      ]
        .map(csvCell)
        .join(",");
    }),
  ].join("\n");
}

export async function contractor1099Summary(companyId: number, year: number): Promise<Contractor1099Row[]> {
  const [rows, onboardingRows] = await Promise.all([
    sql<{
      employee_id: number;
      contractor_name: string;
      email: string;
      prior_ytd_year: number | string | null;
      prior_ytd_gross: string | number | null;
      blossom_paid: string | number;
    }>(
      `select e.id as employee_id,
              e.first_name || ' ' || e.last_name as contractor_name,
              e.email,
              e.prior_ytd_year,
              e.prior_ytd_gross,
              coalesce(sum(case when r.id is not null then s.gross_pay else 0 end), 0) as blossom_paid
       from employees e
       left join pay_stubs s on s.employee_id = e.id
       left join pay_runs r on r.id = s.pay_run_id and r.company_id = $1 and r.period_end >= $2 and r.period_end < $3
       where e.company_id = $1 and e.worker_type = '1099'
       group by e.id, e.first_name, e.last_name, e.email, e.prior_ytd_year, e.prior_ytd_gross
       order by e.last_name, e.first_name`,
      [companyId, `${year}-01-01`, `${year + 1}-01-01`],
    ),
    sql<{
      employee_id: number;
      address_line1: string;
      city: string;
      state: string;
      postal_code: string;
      i9_ssn_last4: string;
    }>(
      `select e.id as employee_id, o.address_line1, o.city, o.state, o.postal_code, o.i9_ssn_last4
       from employees e
       left join employee_onboarding o on o.employee_id = e.id
       where e.company_id = $1 and e.worker_type = '1099'`,
      [companyId],
    ),
  ]);
  const infoById = new Map(onboardingRows.map((row) => [row.employee_id, row]));
  return rows.map((row) => {
    const info = infoById.get(row.employee_id);
    const blossomPaid = roundMoney(num(row.blossom_paid));
    const priorYtdPaid = row.prior_ytd_year != null && Number(row.prior_ytd_year) === year ? roundMoney(num(row.prior_ytd_gross)) : 0;
    const totalPaid = roundMoney(blossomPaid + priorYtdPaid);
    return {
      employeeId: row.employee_id,
      contractorName: row.contractor_name,
      email: row.email ?? "",
      year,
      blossomPaid,
      priorYtdPaid,
      totalPaid,
      requires1099Nec: totalPaid >= CONTRACTOR_1099_THRESHOLD,
      missingAddress: !info?.address_line1 || !info.city || !info.state || !info.postal_code,
      missingTin: !info?.i9_ssn_last4,
    };
  });
}

export async function contractor1099SummaryCsv(companyId: number, year: number): Promise<string> {
  const rows = await contractor1099Summary(companyId, year);
  const w9s = await listContractorW9(companyId).catch(() => new Map<number, ContractorW9View>());
  const header = [
    "Contractor",
    "Email",
    "Year",
    "Blossom Payments",
    "Prior YTD Payments",
    "Total Paid (Box 1)",
    "Requires 1099-NEC (>= $600)",
    "Missing Address",
    "Missing TIN/W-9",
    "W-9 signed",
    "W-9 signed at",
    "W-9 legal name",
    "W-9 business name",
    "W-9 tax classification",
    "TIN type",
    "TIN (masked)",
    "W-9 address",
  ];
  return [
    "1099-NEC contractor payment summary and checklist your CPA can use for filing. Blossom does not e-file Form 1099-NEC.",
    header.join(","),
    ...rows.map((row) =>
      [
        row.contractorName,
        row.email,
        String(row.year),
        row.blossomPaid.toFixed(2),
        row.priorYtdPaid.toFixed(2),
        row.totalPaid.toFixed(2),
        row.requires1099Nec ? "yes" : "no",
        row.missingAddress ? "yes" : "no",
        w9s.get(row.employeeId)?.signedAt ? "no" : row.missingTin ? "yes" : "no",
        w9s.get(row.employeeId)?.signedAt ? "yes" : "no",
        w9s.get(row.employeeId)?.signedAt ?? "",
        w9s.get(row.employeeId)?.legalName ?? "",
        w9s.get(row.employeeId)?.businessName ?? "",
        w9s.get(row.employeeId) ? W9_CLASSIFICATION_LABELS[w9s.get(row.employeeId)!.taxClassification] : "",
        w9s.get(row.employeeId)?.tinType?.toUpperCase() ?? "",
        w9s.get(row.employeeId)?.tinMasked ?? "",
        w9s.get(row.employeeId)
          ? [
              w9s.get(row.employeeId)!.addressLine1,
              w9s.get(row.employeeId)!.city,
              w9s.get(row.employeeId)!.state,
              w9s.get(row.employeeId)!.postalCode,
            ]
              .filter(Boolean)
              .join(", ")
          : "",
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export async function calculateForm941(companyId: number, year: number, quarter: 1 | 2 | 3 | 4): Promise<Form941Worksheet> {
  const bounds = quarterDateBounds(year, quarter);
  const [employees, stubs] = await Promise.all([
    sql<{
      id: number;
      prior_ytd_year: number | string | null;
      prior_ytd_gross: string | number | null;
      prior_ytd_ss_wages: string | number | null;
    }>(
      `select id, prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages
       from employees
       where company_id = $1 and coalesce(worker_type, 'w2') = 'w2'`,
      [companyId],
    ),
    sql<{
      employee_id: number;
      period_end: string;
      gross_pay: string | number;
      retirement_employee: string | number;
      federal_withholding: string | number;
    }>(
      `select s.employee_id, r.period_end::text as period_end, s.gross_pay, s.retirement_employee, s.federal_withholding
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       join employees e on e.id = s.employee_id
       where r.company_id = $1
         and coalesce(e.worker_type, 'w2') = 'w2'
         and r.period_end >= $2
         and r.period_end < $3
       order by r.period_end asc, r.id asc, s.id asc`,
      [companyId, `${year}-01-01`, bounds.endExclusive],
    ),
  ]);

  const cumSs = new Map<number, number>();
  const cumMed = new Map<number, number>();
  for (const emp of employees) {
    const hasPrior = emp.prior_ytd_year != null && Number(emp.prior_ytd_year) === year;
    cumSs.set(emp.id, hasPrior ? Math.max(0, num(emp.prior_ytd_ss_wages)) : 0);
    cumMed.set(emp.id, hasPrior ? Math.max(0, num(emp.prior_ytd_gross)) : 0);
  }

  const paidInQuarter = new Set<number>();
  let wagesTipsOtherComp = 0;
  let federalIncomeTaxWithheld = 0;
  let taxableSocialSecurityWages = 0;
  let taxableMedicareWages = 0;
  let additionalMedicareWages = 0;

  for (const stub of stubs) {
    const periodEnd = String(stub.period_end).slice(0, 10);
    const gross = Math.max(0, num(stub.gross_pay));
    const taxableFed = Math.max(0, gross - num(stub.retirement_employee));
    const prevSs = cumSs.get(stub.employee_id) ?? 0;
    const prevMed = cumMed.get(stub.employee_id) ?? 0;

    const remainingSs = Math.max(0, socialSecurityWageBaseForYear(year) - prevSs);
    const ssSlice = Math.min(taxableFed, remainingSs);
    const nextMed = prevMed + taxableFed;
    const addlMedSlice = Math.max(0, nextMed - Math.max(prevMed, ADDITIONAL_MEDICARE_THRESHOLD));

    cumSs.set(stub.employee_id, prevSs + taxableFed);
    cumMed.set(stub.employee_id, nextMed);

    if (periodEnd >= bounds.start && periodEnd < bounds.endExclusive) {
      paidInQuarter.add(stub.employee_id);
      wagesTipsOtherComp += taxableFed;
      federalIncomeTaxWithheld += Math.max(0, num(stub.federal_withholding));
      taxableSocialSecurityWages += ssSlice;
      taxableMedicareWages += taxableFed;
      additionalMedicareWages += addlMedSlice;
    }
  }

  wagesTipsOtherComp = roundMoney(wagesTipsOtherComp);
  federalIncomeTaxWithheld = roundMoney(federalIncomeTaxWithheld);
  taxableSocialSecurityWages = roundMoney(taxableSocialSecurityWages);
  taxableMedicareWages = roundMoney(taxableMedicareWages);
  additionalMedicareWages = roundMoney(additionalMedicareWages);

  // Form 941 combines employee + employer shares (12.4% SS, 2.9% Medicare, 0.9% Additional Medicare)
  const socialSecurityTax = roundMoney(taxableSocialSecurityWages * (SOCIAL_SECURITY_RATE * 2));
  const medicareTax = roundMoney(taxableMedicareWages * (MEDICARE_RATE * 2));
  const additionalMedicareTax = roundMoney(additionalMedicareWages * ADDITIONAL_MEDICARE_RATE);
  const totalSocialSecurityAndMedicareTaxes = roundMoney(socialSecurityTax + medicareTax + additionalMedicareTax);
  const totalTaxLiability = roundMoney(federalIncomeTaxWithheld + totalSocialSecurityAndMedicareTaxes);

  return {
    year,
    quarter,
    periodStart: bounds.start,
    periodEnd: bounds.endInclusive,
    socialSecurityWageBase: socialSecurityWageBaseForYear(year),
    employeeCount: paidInQuarter.size,
    wagesTipsOtherComp,
    federalIncomeTaxWithheld,
    taxableSocialSecurityWages,
    socialSecurityTax,
    taxableMedicareWages,
    medicareTax,
    additionalMedicareWages,
    additionalMedicareTax,
    totalSocialSecurityAndMedicareTaxes,
    totalTaxLiability,
    disclaimer:
      "Form 941 worksheet for employer/CPA preparation only. Blossom does not e-file Form 941 or remit federal taxes to the IRS.",
  };
}

export async function form941Csv(companyId: number, year: number, quarter: 1 | 2 | 3 | 4): Promise<string> {
  const w = await calculateForm941(companyId, year, quarter);
  const rows: Array<[string, string, string]> = [
    ["Line 1", "Number of W-2 employees who received wages/tips", String(w.employeeCount)],
    ["Line 2", "Wages, tips, and other compensation", w.wagesTipsOtherComp.toFixed(2)],
    ["Line 3", "Federal income tax withheld from wages/tips", w.federalIncomeTaxWithheld.toFixed(2)],
    ["Line 5a (col 1)", `Taxable Social Security wages (capped at $${w.socialSecurityWageBase.toLocaleString()})`, w.taxableSocialSecurityWages.toFixed(2)],
    ["Line 5a (col 2)", "Social Security tax (12.4% combined)", w.socialSecurityTax.toFixed(2)],
    ["Line 5c (col 1)", "Taxable Medicare wages & tips", w.taxableMedicareWages.toFixed(2)],
    ["Line 5c (col 2)", "Medicare tax (2.9% combined)", w.medicareTax.toFixed(2)],
    ["Line 5d (col 1)", "Taxable wages subject to Additional Medicare Tax (>$200,000)", w.additionalMedicareWages.toFixed(2)],
    ["Line 5d (col 2)", "Additional Medicare Tax withholding (0.9%)", w.additionalMedicareTax.toFixed(2)],
    ["Line 5e", "Total Social Security and Medicare taxes", w.totalSocialSecurityAndMedicareTaxes.toFixed(2)],
    ["Line 6 / 10", "Total Form 941 tax liability", w.totalTaxLiability.toFixed(2)],
  ];
  return [
    `Form 941 Quarterly Tax Summary Worksheet - ${w.year} Q${w.quarter} (${w.periodStart} to ${w.periodEnd}). ${w.disclaimer}`,
    ["Line", "Description", "Amount"].join(","),
    ...rows.map((r) => r.map(csvCell).join(",")),
  ].join("\n");
}

export async function calculateForm940(companyId: number, year: number): Promise<Form940Worksheet> {
  const rows = await sql<{
    employee_id: number;
    employee_name: string;
    prior_ytd_year: number | string | null;
    prior_ytd_gross: string | number | null;
    prior_ytd_futa_wages: string | number | null;
    blossom_wages: string | number;
  }>(
    `select e.id as employee_id,
            e.first_name || ' ' || e.last_name as employee_name,
            e.prior_ytd_year,
            e.prior_ytd_gross,
            e.prior_ytd_futa_wages,
            coalesce(sum(case when r.id is not null then s.gross_pay else 0 end), 0) as blossom_wages
     from employees e
     left join pay_stubs s on s.employee_id = e.id
     left join pay_runs r on r.id = s.pay_run_id and r.company_id = $1 and r.period_end >= $2 and r.period_end < $3
     where e.company_id = $1 and coalesce(e.worker_type, 'w2') = 'w2'
     group by e.id, e.first_name, e.last_name, e.prior_ytd_year, e.prior_ytd_gross, e.prior_ytd_futa_wages
     order by e.last_name, e.first_name`,
    [companyId, `${year}-01-01`, `${year + 1}-01-01`],
  );

  const employees: Form940EmployeeRow[] = [];
  for (const row of rows) {
    const hasPrior = row.prior_ytd_year != null && Number(row.prior_ytd_year) === year;
    const priorYtdFutaWages = hasPrior ? roundMoney(Math.max(0, num(row.prior_ytd_futa_wages))) : 0;
    const priorGross = hasPrior ? roundMoney(Math.max(0, num(row.prior_ytd_gross))) : 0;
    const blossomWages = roundMoney(Math.max(0, num(row.blossom_wages)));
    if (blossomWages === 0 && priorYtdFutaWages === 0 && priorGross === 0) continue;

    const totalPayments = roundMoney(Math.max(priorGross, priorYtdFutaWages) + blossomWages);
    const remainingFutaCap = Math.max(0, FUTA_WAGE_BASE - priorYtdFutaWages);
    const blossomPeriodFutaTaxableWages = roundMoney(Math.min(blossomWages, remainingFutaCap));
    const futaTaxableWages = roundMoney(Math.min(FUTA_WAGE_BASE, priorYtdFutaWages + blossomWages));
    const excessOverFutaCap = roundMoney(Math.max(0, totalPayments - futaTaxableWages));
    const netFutaTax = roundMoney(futaTaxableWages * FUTA_NET_RATE);
    const blossomPeriodFutaTax = roundMoney(blossomPeriodFutaTaxableWages * FUTA_NET_RATE);

    employees.push({
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      priorYtdFutaWages,
      blossomWages,
      totalPayments,
      excessOverFutaCap,
      futaTaxableWages,
      blossomPeriodFutaTaxableWages,
      netFutaTax,
      blossomPeriodFutaTax,
    });
  }

  const totalPayments = roundMoney(employees.reduce((sum, e) => sum + e.totalPayments, 0));
  const paymentsExemptOrExcess = roundMoney(employees.reduce((sum, e) => sum + e.excessOverFutaCap, 0));
  const totalFutaTaxableWages = roundMoney(employees.reduce((sum, e) => sum + e.futaTaxableWages, 0));
  const blossomPeriodFutaTaxableWages = roundMoney(employees.reduce((sum, e) => sum + e.blossomPeriodFutaTaxableWages, 0));
  const netFutaTax = roundMoney(totalFutaTaxableWages * FUTA_NET_RATE);
  const blossomPeriodFutaTax = roundMoney(blossomPeriodFutaTaxableWages * FUTA_NET_RATE);

  return {
    year,
    futaWageBase: FUTA_WAGE_BASE,
    futaNetRate: FUTA_NET_RATE,
    employeeCount: employees.length,
    totalPayments,
    paymentsExemptOrExcess,
    totalFutaTaxableWages,
    blossomPeriodFutaTaxableWages,
    netFutaTax,
    blossomPeriodFutaTax,
    employees,
    disclaimer:
      "Form 940 FUTA worksheet for employer/CPA preparation only (assumes standard 0.6% net FUTA rate after state unemployment credit). Blossom does not e-file Form 940 or remit federal taxes.",
  };
}

export async function form940Csv(companyId: number, year: number): Promise<string> {
  const w = await calculateForm940(companyId, year);
  const summaryRows: Array<[string, string, string]> = [
    ["Line 3", "Total payments to all W-2 employees", w.totalPayments.toFixed(2)],
    ["Line 5", `Total payments to each employee in excess of $${w.futaWageBase.toLocaleString()}`, w.paymentsExemptOrExcess.toFixed(2)],
    ["Line 7", "Total taxable FUTA wages", w.totalFutaTaxableWages.toFixed(2)],
    ["Line 8", "FUTA tax before adjustments (0.6% net rate)", w.netFutaTax.toFixed(2)],
    ["Blossom Period", "Taxable FUTA wages earned in Blossom runs (after prior YTD)", w.blossomPeriodFutaTaxableWages.toFixed(2)],
    ["Blossom Period", "Net FUTA tax due on Blossom runs (0.6%)", w.blossomPeriodFutaTax.toFixed(2)],
  ];
  const empHeader = [
    "Employee",
    "Prior YTD FUTA Wages",
    "Blossom Wages",
    "Total Payments",
    "Excess Over $7,000",
    "Total FUTA Taxable",
    "Blossom Period FUTA Taxable",
    "Net FUTA Tax (0.6%)",
  ];
  return [
    `Form 940 Annual FUTA Tax Summary Worksheet - ${w.year}. ${w.disclaimer}`,
    ["Line", "Description", "Amount"].join(","),
    ...summaryRows.map((r) => r.map(csvCell).join(",")),
    "",
    empHeader.join(","),
    ...w.employees.map((e) =>
      [
        e.employeeName,
        e.priorYtdFutaWages.toFixed(2),
        e.blossomWages.toFixed(2),
        e.totalPayments.toFixed(2),
        e.excessOverFutaCap.toFixed(2),
        e.futaTaxableWages.toFixed(2),
        e.blossomPeriodFutaTaxableWages.toFixed(2),
        e.netFutaTax.toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}
