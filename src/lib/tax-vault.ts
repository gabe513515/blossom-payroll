import { decryptSecret } from "./crypto-secret";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { nec1099Pdf, w2Pdf } from "./tax-forms-pdf";

export type TaxVaultYearSummary = {
  year: number;
  formType: "W-2" | "1099-NEC";
  workerType: "w2" | "1099";
  employeeName: string;
  employerName: string;
  employerEin: string;
  maskedSsn: string;
  stateCode: string;
  wages: number;
  federalWithholding: number;
  socialSecurityWages: number;
  socialSecurityTax: number;
  medicareWages: number;
  medicareTax: number;
  reportedTips: number;
  stateWithholding: number;
  netPay: number;
  meets1099Threshold: boolean;
  pdfUrl: string;
};

/**
 * Formats any SSN/TIN or last-4 string strictly as ***-**-1234.
 * Never returns more than the last 4 digits.
 */
export function maskSsn(rawOrLast4: string | null | undefined): string {
  const digits = String(rawOrLast4 ?? "").replace(/\D/g, "");
  const last4 = digits.length >= 4 ? digits.slice(-4) : "";
  return last4 ? `***-**-${last4}` : "***-**-****";
}

async function loadSelfWorkerTaxProfile(companyId: number, employeeId: number) {
  const rows = await sql<{
    id: number;
    company_id: number;
    first_name: string;
    last_name: string;
    worker_type: string;
    tax_state: string;
    ssn_last4: string;
    prior_ytd_year: number | null;
    prior_ytd_gross: string | number | null;
    prior_ytd_ss_wages: string | number | null;
    prior_ytd_fed_withholding: string | number | null;
    prior_ytd_state_withholding: string | number | null;
    i9_ssn_last4: string | null;
    w9_tin_last4: string | null;
    company_name: string;
    company_ein: string;
    company_tax_state: string;
  }>(
    `select e.id, e.company_id, e.first_name, e.last_name, e.worker_type, e.tax_state,
            coalesce(e.ssn_last4, '') as ssn_last4,
            e.prior_ytd_year, e.prior_ytd_gross, e.prior_ytd_ss_wages,
            e.prior_ytd_fed_withholding, e.prior_ytd_state_withholding,
            o.i9_ssn_last4,
            w.tin_last4 as w9_tin_last4,
            c.name as company_name, c.ein as company_ein, c.tax_state as company_tax_state
     from employees e
     join companies c on c.id = e.company_id
     left join employee_onboarding o on o.employee_id = e.id and o.company_id = e.company_id
     left join contractor_w9 w on w.employee_id = e.id and w.company_id = e.company_id
     where e.id = $1 and e.company_id = $2
     limit 1`,
    [employeeId, companyId],
  );
  return rows[0] ?? null;
}

export async function getMyTaxVault(companyId: number, employeeId: number): Promise<{
  workerType: "w2" | "1099";
  formType: "W-2" | "1099-NEC";
  employeeName: string;
  employerName: string;
  maskedSsn: string;
  years: TaxVaultYearSummary[];
} | null> {
  const profile = await loadSelfWorkerTaxProfile(companyId, employeeId);
  if (!profile) return null;

  const workerType: "w2" | "1099" = profile.worker_type === "1099" ? "1099" : "w2";
  const formType: "W-2" | "1099-NEC" = workerType === "1099" ? "1099-NEC" : "W-2";
  const employeeName = `${profile.first_name} ${profile.last_name}`.trim();
  const rawLast4 =
    workerType === "1099"
      ? profile.w9_tin_last4 || profile.ssn_last4 || profile.i9_ssn_last4
      : profile.ssn_last4 || profile.i9_ssn_last4 || profile.w9_tin_last4;
  const maskedSsn = maskSsn(rawLast4);
  const employerEin = decryptSecret(profile.company_ein ?? "");
  const stateCode = profile.tax_state || profile.company_tax_state || "TX";

  const rows = await sql<{
    tax_year: number | string;
    wages: string | number;
    federal: string | number;
    ss: string | number;
    medicare: string | number;
    tips: string | number;
    state: string | number;
    net_pay: string | number;
  }>(
    `select coalesce(r.tax_year, cast(substr(coalesce(r.pay_date::text, r.period_end::text), 1, 4) as integer)) as tax_year,
            coalesce(sum(s.gross_pay), 0) as wages,
            coalesce(sum(s.federal_withholding), 0) as federal,
            coalesce(sum(s.social_security), 0) as ss,
            coalesce(sum(s.medicare + coalesce(s.additional_medicare, 0)), 0) as medicare,
            coalesce(sum(coalesce(s.tips, 0)), 0) as tips,
            coalesce(sum(s.state_withholding), 0) as state,
            coalesce(sum(s.net_pay), 0) as net_pay
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where s.employee_id = $1 and r.company_id = $2 and r.status <> 'voided'
     group by coalesce(r.tax_year, cast(substr(coalesce(r.pay_date::text, r.period_end::text), 1, 4) as integer))
     order by tax_year desc`,
    [employeeId, companyId],
  );

  const byYear = new Map<number, TaxVaultYearSummary>();
  for (const row of rows) {
    const year = Number(row.tax_year);
    if (!Number.isInteger(year) || year < 2000) continue;
    const wages = roundMoney(Number(row.wages ?? 0));
    byYear.set(year, {
      year,
      formType,
      workerType,
      employeeName,
      employerName: profile.company_name,
      employerEin,
      maskedSsn,
      stateCode,
      wages,
      federalWithholding: roundMoney(Number(row.federal ?? 0)),
      socialSecurityWages: wages,
      socialSecurityTax: roundMoney(Number(row.ss ?? 0)),
      medicareWages: wages,
      medicareTax: roundMoney(Number(row.medicare ?? 0)),
      reportedTips: roundMoney(Number(row.tips ?? 0)),
      stateWithholding: roundMoney(Number(row.state ?? 0)),
      netPay: roundMoney(Number(row.net_pay ?? 0)),
      meets1099Threshold: workerType === "1099" ? wages >= 600 : false,
      pdfUrl: `/api/my-pay/tax-forms/${year}/pdf`,
    });
  }

  // Merge prior YTD if recorded for a year
  if (profile.prior_ytd_year && Number(profile.prior_ytd_gross ?? 0) > 0) {
    const y = Number(profile.prior_ytd_year);
    const existing = byYear.get(y);
    const priorGross = roundMoney(Number(profile.prior_ytd_gross ?? 0));
    const priorSs = roundMoney(Number(profile.prior_ytd_ss_wages ?? priorGross));
    const priorFed = roundMoney(Number(profile.prior_ytd_fed_withholding ?? 0));
    const priorState = roundMoney(Number(profile.prior_ytd_state_withholding ?? 0));
    if (existing) {
      existing.wages = roundMoney(existing.wages + priorGross);
      existing.socialSecurityWages = roundMoney(existing.socialSecurityWages + priorSs);
      existing.medicareWages = roundMoney(existing.medicareWages + priorGross);
      existing.federalWithholding = roundMoney(existing.federalWithholding + priorFed);
      existing.stateWithholding = roundMoney(existing.stateWithholding + priorState);
      existing.meets1099Threshold = workerType === "1099" ? existing.wages >= 600 : false;
    } else {
      byYear.set(y, {
        year: y,
        formType,
        workerType,
        employeeName,
        employerName: profile.company_name,
        employerEin,
        maskedSsn,
        stateCode,
        wages: priorGross,
        federalWithholding: priorFed,
        socialSecurityWages: priorSs,
        socialSecurityTax: 0,
        medicareWages: priorGross,
        medicareTax: 0,
        reportedTips: 0,
        stateWithholding: priorState,
        netPay: 0,
        meets1099Threshold: workerType === "1099" ? priorGross >= 600 : false,
        pdfUrl: `/api/my-pay/tax-forms/${y}/pdf`,
      });
    }
  }

  const years = Array.from(byYear.values()).sort((a, b) => b.year - a.year);
  return {
    workerType,
    formType,
    employeeName,
    employerName: profile.company_name,
    maskedSsn,
    years,
  };
}

export async function buildMyTaxFormPdf(companyId: number, employeeId: number, year: number): Promise<{
  filename: string;
  pdf: Buffer;
  summary: TaxVaultYearSummary;
} | null> {
  const vault = await getMyTaxVault(companyId, employeeId);
  if (!vault) return null;
  const summary = vault.years.find((y) => y.year === year);
  if (!summary) return null;

  if (summary.workerType === "1099") {
    return {
      filename: `1099-nec-${year}.pdf`,
      summary,
      pdf: nec1099Pdf({
        year,
        payerName: summary.employerName,
        ein: summary.employerEin,
        recipient: summary.employeeName,
        recipientTinMasked: summary.maskedSsn,
        amount: summary.wages,
      }),
    };
  }

  return {
    filename: `w-2-${year}.pdf`,
    summary,
    pdf: w2Pdf({
      year,
      employerName: summary.employerName,
      ein: summary.employerEin,
      employeeName: summary.employeeName,
      employeeSsnMasked: summary.maskedSsn,
      wages: summary.wages,
      federal: summary.federalWithholding,
      socialSecurityWages: summary.socialSecurityWages,
      socialSecurity: summary.socialSecurityTax,
      medicareWages: summary.medicareWages,
      medicare: summary.medicareTax,
      reportedTips: summary.reportedTips,
      state: summary.stateWithholding,
      stateCode: summary.stateCode,
    }),
  };
}
