// Emails the complete payroll report bundle for a finalized pay run to the
// company owner's account email. Triggered automatically when payroll runs
// (manual or automatic) and on demand from the "Email Reports to Owner" button.
//
// Delivery never throws: a failed or unconfigured email is logged, audited, and
// reported back as a structured result so a completed payroll run is never
// rolled back or blocked by email problems.

import {
  buildAccountingJournal,
  buildIifJournal,
  buildQuickBooksCsv,
  buildXeroJournalCsv,
} from "./accounting-journal";
import { writeAudit } from "./audit";
import { csvCell } from "./csv";
import { decryptSecret } from "./crypto-secret";
import { sql } from "./db";
import { calculateEftpsDueDate, determineDepositSchedule } from "./eftps-schedule";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { roundMoney } from "./labor";
import { buildNachaFile, isValidAbaRouting, NachaError, normalizeEin, type NachaEntry } from "./nacha";
import { asPayFrequency } from "./pay-schedule";
import { paydayFor } from "./payroll";
import {
  buildCashRequirementReport,
  buildDepartmentLocationLaborReport,
  buildPayrollRegisterCsv,
  buildPayrollRegisterPdf,
  buildWorkersCompReport,
  type PayrollRegisterRow,
} from "./payroll-reports";
import { decryptedBank, getCompanyProfile } from "./queries";
import { federalDepositSummary } from "./tax-deposit";

export type OwnerEmailResolution = {
  email: string;
  name: string;
  source: "company_owner" | "company_admin" | "owner_invite" | "none";
};

export type ReportAttachment = {
  filename: string;
  content: string;
  contentType: string;
  label: string;
};

export type OwnerPayrollReportBundle = {
  runId: number;
  companyName: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  status: string;
  subject: string;
  text: string;
  html: string;
  attachments: ReportAttachment[];
  achIncluded: boolean;
  achNote: string;
};

export type OwnerPayrollEmailResult = {
  status: "sent" | "skipped" | "failed";
  runId: number;
  recipient: string;
  recipientMasked: string;
  recipientSource: OwnerEmailResolution["source"];
  attachments: string[];
  achIncluded: boolean;
  achNote: string;
  detail: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function maskEmail(email: string): string {
  const value = email.trim();
  const at = value.indexOf("@");
  if (at <= 0) return value ? "***" : "";
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Masks Social Security numbers (dashed or labeled) in email bodies and report CSVs.
 * The NACHA .ach file is never passed through this because its fixed-width bank
 * records must stay byte-exact for the bank.
 */
export function maskSensitiveNumbers(text: string): string {
  return text
    .replace(/\b(\d{3})-(\d{2})-(\d{4})\b/g, "***-**-$3")
    .replace(/\b(ssn|social security(?: number)?|tin)\b(\s*[:#,]?\s*)(\d{5})(\d{4})\b/gi, "$1$2*****$4");
}

function num(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number): string {
  return `$${roundMoney(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Resolves the company owner's account email.
 * 1. The company admin whose login created/owns the company (earliest password
 *    account among company_admins), otherwise the first company admin.
 * 2. Any other company admin with an account email.
 * 3. A pending or accepted admin (owner) invite for firm-created companies.
 */
export async function resolveCompanyOwnerEmail(companyId: number): Promise<OwnerEmailResolution> {
  const admins = await sql<{ sub: string; email: string; account_email: string | null; account_name: string | null; account_created: string | null }>(
    `select a.sub, a.email, p.email as account_email, p.name as account_name, p.created_at::text as account_created
     from company_admins a
     left join password_accounts p on a.sub = 'password:' || p.id::text
     where a.company_id = $1`,
    [companyId],
  ).catch(() => []);

  const candidates = admins
    .map((row) => ({
      email: (row.account_email || row.email || "").trim().toLowerCase(),
      name: (row.account_name || "").trim(),
      created: row.account_created,
      sub: row.sub,
    }))
    .filter((row) => EMAIL_PATTERN.test(row.email))
    .sort((a, b) => {
      if (a.created && b.created) return a.created.localeCompare(b.created) || a.sub.localeCompare(b.sub);
      if (a.created) return -1;
      if (b.created) return 1;
      return a.sub.localeCompare(b.sub);
    });

  if (candidates[0]) {
    return { email: candidates[0].email, name: candidates[0].name, source: "company_owner" };
  }
  if (candidates[1]) {
    return { email: candidates[1].email, name: candidates[1].name, source: "company_admin" };
  }

  const invite = (
    await sql<{ email: string }>(
      `select email from company_invites
       where company_id = $1 and role = 'admin'
       order by created_at asc, id asc
       limit 1`,
      [companyId],
    ).catch(() => [])
  )[0];
  const inviteEmail = (invite?.email ?? "").trim().toLowerCase();
  if (EMAIL_PATTERN.test(inviteEmail)) {
    return { email: inviteEmail, name: "", source: "owner_invite" };
  }
  return { email: "", name: "", source: "none" };
}

type RunRow = {
  id: number;
  period_start: string;
  period_end: string;
  status: string;
  pay_frequency: string;
};

type StubRow = {
  employee_id: number;
  name: string;
  department: string | null;
  worker_type: string | null;
  workers_comp_class: string | null;
  regular_hours: string;
  overtime_hours: string;
  hourly_rate: string;
  gross_pay: string;
  federal_withholding: string;
  state_withholding: string;
  local_withholding: string;
  social_security: string;
  medicare: string;
  additional_medicare: string;
  benefits: string;
  withholding: string;
  net_pay: string;
};

async function loadRun(companyId: number, runId: number): Promise<RunRow | null> {
  const rows = await sql<RunRow>(
    `select id, period_start::text as period_start, period_end::text as period_end, status, pay_frequency
     from pay_runs where id = $1 and company_id = $2`,
    [runId, companyId],
  );
  return rows[0] ?? null;
}

async function loadRegisterRows(companyId: number, runId: number): Promise<{ rows: PayrollRegisterRow[]; stubs: StubRow[] }> {
  const stubs = await sql<StubRow>(
    `select s.employee_id, e.first_name || ' ' || e.last_name as name,
            coalesce(d.name, 'General') as department,
            coalesce(e.worker_type, 'w2') as worker_type,
            coalesce(e.workers_comp_class, '') as workers_comp_class,
            coalesce(s.regular_hours, 0)::text as regular_hours,
            coalesce(s.overtime_hours, 0)::text as overtime_hours,
            coalesce(s.pay_rate, 0)::text as hourly_rate,
            coalesce(s.gross_pay, 0)::text as gross_pay,
            coalesce(s.federal_withholding, 0)::text as federal_withholding,
            coalesce(s.state_withholding, 0)::text as state_withholding,
            (coalesce(s.local_withholding, 0) + coalesce(s.sdi_withholding, 0) + coalesce(s.pfml_withholding, 0))::text as local_withholding,
            coalesce(s.social_security, 0)::text as social_security,
            (coalesce(s.medicare, 0) + coalesce(s.additional_medicare, 0))::text as medicare,
            coalesce(s.additional_medicare, 0)::text as additional_medicare,
            (coalesce(s.retirement_employee, 0) + coalesce(s.other_deductions, 0) + coalesce(s.garnishment_total, 0))::text as benefits,
            coalesce(s.withholding, 0)::text as withholding,
            coalesce(s.net_pay, 0)::text as net_pay
     from pay_stubs s
     join employees e on e.id = s.employee_id
     left join departments d on d.id = e.department_id
     where s.pay_run_id = $1 and e.company_id = $2
     order by e.last_name, e.first_name`,
    [runId, companyId],
  );
  const rows: PayrollRegisterRow[] = stubs.map((s) => ({
    employeeId: s.employee_id,
    employeeName: s.name,
    department: s.department || "General",
    workerType: s.worker_type || "w2",
    regularHours: num(s.regular_hours),
    overtimeHours: num(s.overtime_hours),
    hourlyRate: num(s.hourly_rate),
    grossPay: num(s.gross_pay),
    federalTax: num(s.federal_withholding),
    stateTax: num(s.state_withholding),
    localTax: num(s.local_withholding),
    socialSecurity: num(s.social_security),
    medicare: num(s.medicare),
    benefitsDeductions: num(s.benefits),
    netPay: num(s.net_pay),
    workersCompClassCode: s.workers_comp_class || undefined,
  }));
  return { rows, stubs };
}

function csvAttachment(filename: string, label: string, content: string, contentType = "text/csv"): ReportAttachment {
  return { filename, label, content: maskSensitiveNumbers(content), contentType };
}

async function buildAchAttachment(
  companyId: number,
  run: RunRow,
  payDate: string,
): Promise<{ attachment: ReportAttachment | null; note: string; entryCount: number; total: number }> {
  const company = (
    await sql<{ name: string; ein: string; ach_bank_routing: string; ach_bank_name: string }>(
      "select name, ein, ach_bank_routing, ach_bank_name from companies where id = $1",
      [companyId],
    )
  )[0];
  const bankRouting = decryptSecret(company?.ach_bank_routing ?? "").replace(/\s/g, "");
  const ein = normalizeEin(decryptSecret(company?.ein ?? ""));
  const missing: string[] = [];
  if (!isValidAbaRouting(bankRouting)) missing.push("your company's bank routing number");
  if (!/^\d{9}$/.test(ein)) missing.push("your company's EIN");
  if (missing.length > 0) {
    return {
      attachment: null,
      entryCount: 0,
      total: 0,
      note: `The NACHA .ach direct deposit file was not attached because ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not set yet. Add ${missing.length === 1 ? "it" : "them"} under Bank ACH settings on the Payroll page, then download the .ach file there.`,
    };
  }
  const stubs = await sql<{
    employee_id: number;
    employee_name: string;
    net_pay: string | number;
    bank_routing: string;
    bank_account: string;
    bank_account_type: string;
  }>(
    `select s.employee_id, e.first_name || ' ' || e.last_name as employee_name, s.net_pay,
            e.bank_routing, e.bank_account, e.bank_account_type
     from pay_stubs s
     join employees e on e.id = s.employee_id
     where s.pay_run_id = $1 and e.company_id = $2
     order by e.last_name, e.first_name, e.id`,
    [run.id, companyId],
  );
  const entries: NachaEntry[] = stubs.map((stub) => {
    const bank = decryptedBank({ bank_routing: stub.bank_routing ?? "", bank_account: stub.bank_account ?? "" });
    return {
      employeeId: stub.employee_id,
      name: stub.employee_name,
      routing: bank.routing,
      account: bank.account,
      accountType: stub.bank_account_type ?? "checking",
      netPay: num(stub.net_pay),
    };
  });
  try {
    const file = buildNachaFile({
      origin: { bankRouting, bankName: company?.ach_bank_name ?? "", companyName: company?.name ?? "", ein },
      entries,
      effectiveDate: payDate,
    });
    const skipped = file.skipped.length;
    return {
      attachment: {
        filename: `blossom-payroll-${run.id}.ach`,
        label: "NACHA direct deposit file (.ach)",
        content: file.content,
        contentType: "text/plain",
      },
      entryCount: file.entryCount,
      total: roundMoney(file.creditCents / 100),
      note:
        `The attached NACHA .ach file pays ${file.entryCount} employee${file.entryCount === 1 ? "" : "s"} (${money(file.creditCents / 100)}) by direct deposit.` +
        (skipped > 0
          ? ` ${skipped} employee${skipped === 1 ? " was" : "s were"} left out because they have no net pay or no valid direct deposit details; pay them by check.`
          : ""),
    };
  } catch (error) {
    const reason = error instanceof NachaError ? error.message : "the bank file could not be created";
    return {
      attachment: null,
      entryCount: 0,
      total: 0,
      note: `The NACHA .ach direct deposit file was not attached because no employee on this run has direct deposit bank details (${reason}). Add employee bank details under People, or print payroll checks.`,
    };
  }
}

export async function buildOwnerPayrollReportBundle(companyId: number, runId: number): Promise<OwnerPayrollReportBundle> {
  const run = await loadRun(companyId, runId);
  if (!run) throw new Error("Pay run was not found.");
  const company = await getCompanyProfile(companyId);
  const periodStart = String(run.period_start).slice(0, 10);
  const periodEnd = String(run.period_end).slice(0, 10);
  const payDate = paydayFor(periodEnd, asPayFrequency(run.pay_frequency));
  const { rows } = await loadRegisterRows(companyId, runId);
  const deposit = await federalDepositSummary(companyId, runId);

  const lookbackRows = await sql<{ deposit: string }>(
    `select coalesce(sum(s.federal_withholding + s.social_security * 2 + s.medicare * 2), 0)::text as deposit
     from pay_runs r
     left join pay_stubs s on s.pay_run_id = r.id
     where r.company_id = $1 and r.status <> 'voided'
     group by r.id`,
    [companyId],
  );
  const lookback = lookbackRows.reduce((sum, r) => sum + num(r.deposit), 0);
  const schedule = determineDepositSchedule(lookback);
  const eftps = calculateEftpsDueDate({ payDate, depositAmount: deposit.totalForm941Deposit, schedule });

  const cash = buildCashRequirementReport({
    rows,
    sutaRate: deposit.sutaRatePercent / 100,
    
  });
  const labor = buildDepartmentLocationLaborReport(rows);
  const workersComp = buildWorkersCompReport(rows);

  const journalStubs = await sql<{
    department_name: string | null;
    worker_type: string | null;
    gross_pay: string | number;
    net_pay: string | number;
    federal_withholding: string | number;
    state_withholding: string | number;
    social_security: string | number;
    medicare: string | number;
    withholding: string | number;
  }>(
    `select d.name as department_name, e.worker_type, s.gross_pay, s.net_pay, s.federal_withholding,
            s.state_withholding, s.social_security, s.medicare, s.withholding
     from pay_stubs s
     join employees e on e.id = s.employee_id
     left join departments d on d.id = e.department_id
     where s.pay_run_id = $1 and e.company_id = $2`,
    [runId, companyId],
  );
  const journal = buildAccountingJournal({
    runId: run.id,
    periodStart,
    periodEnd,
    stubs: journalStubs.map((s) => ({
      departmentName: s.department_name || "General",
      workerType: s.worker_type || "w2",
      grossPay: num(s.gross_pay),
      netPay: num(s.net_pay),
      federalWithholding: num(s.federal_withholding),
      stateWithholding: num(s.state_withholding),
      employeeSocialSecurity: num(s.social_security),
      employeeMedicare: num(s.medicare),
      totalWithholding: num(s.withholding),
    })),
  });

  const csvLines = (lines: Array<Array<string | number>>) =>
    lines.map((line) => line.map((c) => csvCell(c)).join(",")).join("\n") + "\n";

  const cashCsv = csvLines([
    ["Item", "Amount"],
    ["Employee net pay (direct deposit / checks)", cash.employeeNetPay.toFixed(2)],
    ["Employee tax withholdings", cash.employeeWithholdings.toFixed(2)],
    ["Employer Social Security match", cash.employerSocialSecurity.toFixed(2)],
    ["Employer Medicare match", cash.employerMedicare.toFixed(2)],
    ["Employer FUTA (estimated)", cash.employerFuta.toFixed(2)],
    ["Employer SUTA (estimated)", cash.employerSuta.toFixed(2)],
    ["Employer benefits", cash.employerBenefits.toFixed(2)],
    ["Total tax liability", cash.totalTaxLiability.toFixed(2)],
    ["Total cash required", cash.totalCashRequired.toFixed(2)],
  ]);

  const stateDeposit = roundMoney(deposit.stateWithholding + deposit.sutaEstimate);
  const taxCsv = csvLines([
      ["Tax", "Amount", "Deposit method", "Due date", "Notes"],
      ["Federal income tax withheld", deposit.federalIncomeTax.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Employee Social Security", deposit.employeeSocialSecurity.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Employer Social Security", deposit.employerSocialSecurity.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Employee Medicare", deposit.employeeMedicare.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Additional Medicare", deposit.additionalMedicare.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Employer Medicare", deposit.employerMedicare.toFixed(2), "IRS EFTPS", eftps.dueDate, "Form 941 deposit"],
      ["Total federal deposit", deposit.totalForm941Deposit.toFixed(2), "IRS EFTPS", eftps.dueDate, `${eftps.schedule} depositor. ${eftps.ruleExplanation}`],
      ["FUTA accrual (estimated)", deposit.futaAccrual.toFixed(2), "IRS EFTPS", "", "Deposited quarterly once accrued FUTA exceeds $500 (Form 940)"],
      ["State income tax withheld", deposit.stateWithholding.toFixed(2), "State revenue agency", "", "Follow your state's deposit schedule"],
      ["State unemployment (SUTA, estimated)", deposit.sutaEstimate.toFixed(2), "State unemployment agency", "", `Rate ${deposit.sutaRatePercent}%`],
      ["Total state taxes (estimated)", stateDeposit.toFixed(2), "State agencies", "", ""],
  ]);

  const laborCsv =
    [
      ["Department", "Location", "Headcount", "Regular hours", "Overtime hours", "Gross wages", "Employer taxes", "Total labor cost"]
        .map((c) => csvCell(c))
        .join(","),
      ...labor.map((b) =>
        [
          b.department,
          b.location,
          b.headcount,
          b.regularHours.toFixed(2),
          b.overtimeHours.toFixed(2),
          b.grossWages.toFixed(2),
          b.employerTaxes.toFixed(2),
          b.totalLaborCost.toFixed(2),
        ]
          .map((c) => csvCell(c))
          .join(","),
      ),
    ].join("\n") + "\n";

  const ach = await buildAchAttachment(companyId, run, payDate);

  const attachments: ReportAttachment[] = [
    csvAttachment(`blossom-payroll-register-${runId}.csv`, "Payroll Register (CSV)", buildPayrollRegisterCsv(rows)),
    {
      filename: `blossom-payroll-register-${runId}.pdf`,
      label: "Payroll Register (PDF)",
      contentType: "application/pdf",
      content: "",
    },
    csvAttachment(`blossom-cash-requirement-${runId}.csv`, "Cash Requirement Report (CSV)", cashCsv),
    csvAttachment(`blossom-tax-liability-eftps-${runId}.csv`, "Tax Liability & EFTPS Deposit Summary (CSV)", taxCsv),
    csvAttachment(`blossom-labor-cost-${runId}.csv`, "Labor Cost Report (CSV)", laborCsv),
    csvAttachment(`blossom-workers-comp-${runId}.csv`, "Workers' Comp Report (CSV)", workersComp.csv),
    csvAttachment(`blossom-qbo-journal-run-${runId}.iif`, "Accounting GL Export for desktop accounting (IIF)", buildIifJournal(journal), "text/plain"),
    csvAttachment(`blossom-qbo-journal-run-${runId}.csv`, "Accounting GL Export for online accounting (CSV)", buildQuickBooksCsv(journal)),
    csvAttachment(`blossom-xero-journal-run-${runId}.csv`, "Xero GL Export (CSV)", buildXeroJournalCsv(journal)),
  ];
  const pdf = buildPayrollRegisterPdf({ companyName: company.name, periodStart, periodEnd, rows });
  attachments[1] = { ...attachments[1], content: Buffer.from(pdf).toString("base64"), contentType: "application/pdf" };
  if (ach.attachment) attachments.push(ach.attachment);

  const grossTotal = roundMoney(rows.reduce((s, r) => s + r.grossPay, 0));
  const netTotal = roundMoney(rows.reduce((s, r) => s + r.netPay, 0));
  const employeeTaxes = roundMoney(
    rows.reduce((s, r) => s + r.federalTax + r.stateTax + (r.localTax ?? 0) + r.socialSecurity + r.medicare, 0),
  );
  const employerTaxes = roundMoney(
    deposit.employerSocialSecurity + deposit.employerMedicare + cash.employerFuta + cash.employerSuta,
  );

  const summaryRows: Array<[string, string]> = [
    ["Pay period", `${periodStart} to ${periodEnd}`],
    ["Pay date", payDate],
    ["Employees paid", String(rows.length)],
    ["Total gross pay", money(grossTotal)],
    ["Total net pay", money(netTotal)],
    ["Employee taxes withheld", money(employeeTaxes)],
    ["Employer taxes (match + FUTA/SUTA est.)", money(employerTaxes)],
    ["Total cash required", money(cash.totalCashRequired)],
    ["IRS EFTPS federal deposit", `${money(deposit.totalForm941Deposit)} due ${eftps.dueDate}`],
    ["State taxes (withholding + SUTA est.)", money(stateDeposit)],
  ];

  const nextSteps = [
    ach.attachment
      ? "Upload the attached .ach file to your business bank's ACH portal before the pay date to pay employees by direct deposit."
      : "Download the .ach file from the Payroll page once bank details are set, or print payroll checks.",
    `Schedule your federal tax deposit of ${money(deposit.totalForm941Deposit)} in IRS EFTPS (eftps.gov) by ${eftps.dueDate}.`,
    "Remit state withholding and unemployment taxes with your state agencies using the attached Tax Liability summary, or hand these reports to your CPA.",
    "Import the accounting GL export (IIF or CSV) into your accounting software.",
  ];

  const attachmentList = attachments.map((a) => a.label);
  const securityNote =
    "Security: this email and the report files never include full Social Security numbers. The .ach file, when attached, contains employee bank account details needed by your bank; keep it private and upload it only to your bank.";

  const text = maskSensitiveNumbers(
    [
      `${company.name}: payroll reports for ${periodStart} to ${periodEnd}`,
      "",
      ...summaryRows.map(([k, v]) => `${k}: ${v}`),
      "",
      "Attached reports:",
      ...attachmentList.map((label) => `- ${label}`),
      "",
      ach.note,
      "",
      "Next steps:",
      ...nextSteps.map((step, i) => `${i + 1}. ${step}`),
      "",
      securityNote,
      "",
      "You can re-send these reports anytime from the Payroll page with \"Email Reports to Owner\".",
    ].join("\n"),
  );

  const html = brandedEmailHtml({
    title: `Payroll reports: ${periodStart} to ${periodEnd}`,
    bodyHtml: maskSensitiveNumbers(`<p style="margin:0 0 12px;font-size:15px;line-height:1.7;">Here are the payroll reports for <strong>${escapeHtml(company.name)}</strong>.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;">
        ${summaryRows
          .map(
            ([k, v]) =>
              `<tr><td style="padding:6px 8px;border-bottom:1px solid #e3eaf5;color:#5b6d86;font-size:14px;">${escapeHtml(k)}</td><td style="padding:6px 8px;border-bottom:1px solid #e3eaf5;text-align:right;font-weight:700;color:#0d3f8f;font-size:14px;">${escapeHtml(v)}</td></tr>`,
          )
          .join("")}
      </table>
      <p style="margin:0 0 6px;font-weight:700;color:#0d3f8f;">Attached reports</p>
      <ul style="margin:0 0 12px;padding-left:20px;font-size:14px;line-height:1.7;">${attachmentList.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.7;${ach.attachment ? "" : "color:#9a3412;"}">${escapeHtml(ach.note)}</p>
      <p style="margin:0 0 6px;font-weight:700;color:#0d3f8f;">Next steps</p>
      <ol style="margin:0 0 12px;padding-left:20px;font-size:14px;line-height:1.7;">${nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>
      <p style="margin:0 0 8px;font-size:12px;color:#5b6d86;">${escapeHtml(securityNote)}</p>
      <p style="margin:0;font-size:12px;color:#5b6d86;">You can re-send these reports anytime from the Payroll page with &quot;Email Reports to Owner&quot;.</p>`),
  });

  return {
    runId,
    companyName: company.name,
    periodStart,
    periodEnd,
    payDate,
    status: run.status,
    subject: `Payroll reports for ${company.name}: ${periodStart} to ${periodEnd}`,
    text,
    html,
    attachments,
    achIncluded: Boolean(ach.attachment),
    achNote: ach.note,
  };
}

function toBase64(attachment: ReportAttachment): string {
  if (attachment.contentType === "application/pdf") return attachment.content;
  return Buffer.from(attachment.content, "utf8").toString("base64");
}

export function buildResendPayload(bundle: OwnerPayrollReportBundle, to: string): Record<string, unknown> {
  const from = process.env.MAIL_FROM?.trim() || "Blossom Payroll <noreply@blossompayroll.com>";
  const replyTo = process.env.MAIL_REPLY_TO?.trim() || "";
  return {
    from,
    to: [to],
    subject: bundle.subject,
    text: bundle.text,
    html: bundle.html,
    ...(replyTo && replyTo.toLowerCase() !== to.toLowerCase() ? { reply_to: replyTo } : {}),
    attachments: bundle.attachments.map((a) => ({
      filename: a.filename,
      content: toBase64(a),
      content_type: a.contentType,
    })),
  };
}

async function auditDelivery(
  companyId: number,
  input: { actorSub?: string; actorEmail?: string; trigger: "automatic" | "manual" },
  result: OwnerPayrollEmailResult,
): Promise<void> {
  try {
    await writeAudit({
      companyId,
      actorSub: input.actorSub || "system:payroll-reports-email",
      actorEmail: input.actorEmail || "payroll-reports@blossom.local",
      action: result.status === "sent" ? "PAYROLL_REPORTS_EMAILED" : "PAYROLL_REPORTS_EMAIL_FAILED",
      entityType: "payroll",
      entityId: result.runId,
      newValues: {
        trigger: input.trigger,
        status: result.status,
        recipient: result.recipientMasked,
        recipientSource: result.recipientSource,
        attachments: result.attachments,
        achIncluded: result.achIncluded,
        detail: result.detail.slice(0, 240),
      },
    });
  } catch {
    // Audit failures must not affect payroll.
  }
}

export async function sendOwnerPayrollReportsEmail(input: {
  companyId: number;
  runId: number;
  trigger?: "automatic" | "manual";
  actorSub?: string;
  actorEmail?: string;
}): Promise<OwnerPayrollEmailResult> {
  const trigger = input.trigger ?? "automatic";
  const result: OwnerPayrollEmailResult = {
    status: "failed",
    runId: input.runId,
    recipient: "",
    recipientMasked: "",
    recipientSource: "none",
    attachments: [],
    achIncluded: false,
    achNote: "",
    detail: "",
  };
  try {
    const run = await loadRun(input.companyId, input.runId);
    if (!run) {
      result.detail = "Pay run was not found.";
      return result;
    }
    if (run.status === "voided") {
      result.status = "skipped";
      result.detail = "This payroll run was voided, so its reports were not emailed.";
      return result;
    }
    const owner = await resolveCompanyOwnerEmail(input.companyId);
    result.recipient = owner.email;
    result.recipientMasked = maskEmail(owner.email);
    result.recipientSource = owner.source;
    if (!owner.email) {
      result.detail = "No company owner account email was found.";
      console.warn("Payroll report email skipped", { runId: input.runId, reason: "no_owner_email" });
      await auditDelivery(input.companyId, { ...input, trigger }, result);
      return result;
    }

    const bundle = await buildOwnerPayrollReportBundle(input.companyId, input.runId);
    result.attachments = bundle.attachments.map((a) => a.filename);
    result.achIncluded = bundle.achIncluded;
    result.achNote = bundle.achNote;

    const resendKey = process.env.RESEND_API_KEY?.trim() ?? "";
    if (!resendKey) {
      result.status = "skipped";
      result.detail = "RESEND_API_KEY is not set, so the payroll reports email was not sent.";
      console.warn("Payroll report email skipped", {
        runId: input.runId,
        recipient: result.recipientMasked,
        attachments: result.attachments,
        reason: "resend_not_configured",
      });
      await auditDelivery(input.companyId, { ...input, trigger }, result);
      return result;
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${resendKey}`, "content-type": "application/json" },
      body: JSON.stringify(buildResendPayload(bundle, owner.email)),
      signal: AbortSignal.timeout(20_000),
    });
    const raw = await response.text().catch(() => "");
    let parsed: { id?: string; message?: string; error?: string } | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as { id?: string; message?: string; error?: string }) : null;
    } catch {
      parsed = null;
    }
    const providerError = parsed?.error || parsed?.message || "";
    if (!response.ok || providerError) {
      result.detail = `Resend rejected the email (HTTP ${response.status})${providerError ? `: ${providerError.slice(0, 160)}` : "."}`;
      console.error("Payroll report email failed", { runId: input.runId, recipient: result.recipientMasked, detail: result.detail });
    } else {
      result.status = "sent";
      result.detail = `Payroll reports emailed to ${maskEmail(owner.email)}.`;
      try {
        const { recordMail } = await import("./mail-outbox");
        await recordMail(
          { to: owner.email, subject: bundle.subject, text: bundle.text, html: bundle.html },
          { status: "sent", provider: "resend", detail: `Payroll reports email sent with Resend (${bundle.attachments.length} attachments).` },
        );
      } catch {
        // Outbox is best-effort.
      }
    }
  } catch (error) {
    result.status = "failed";
    result.detail = error instanceof Error ? error.message.slice(0, 200) : "Payroll reports email failed.";
    console.error("Payroll report email failed", { runId: input.runId, recipient: result.recipientMasked, detail: result.detail });
  }
  await auditDelivery(input.companyId, { ...input, trigger }, result);
  return result;
}
