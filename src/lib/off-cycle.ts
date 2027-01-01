import { writeAudit } from "./audit";
import { assertBillingAllowsPayroll } from "./billing-guard";
import { isIsoDate } from "./dates";
import { sql } from "./db";
import { roundMoney } from "./labor";
import { asPayFrequency } from "./pay-schedule";
import { getCompanyProfile, getEmployee } from "./queries";
import { calculatePayrollTax, federalTaxTableForYear } from "./tax";
import { resolveTaxYear, type SupportedTaxYear } from "./tax-year";
import { HttpError } from "./validate";

export type OffCycleRunKind = "bonus" | "commission" | "final_paycheck" | "correction";
export type OffCycleWithholdingMethod = "flat_22" | "standard";

export type OffCycleItemInput = {
  employeeId: number;
  amount: number;
  hours?: number;
  note?: string;
};

export type OffCyclePreviewStub = {
  employeeId: number;
  employeeName: string;
  workerType: "w2" | "1099";
  departmentId: number | null;
  worksiteId: number | null;
  grossPay: number;
  bonusPay: number;
  commissionPay: number;
  regularPay: number;
  federalWithholding: number;
  stateWithholding: number;
  socialSecurity: number;
  medicare: number;
  additionalMedicare: number;
  withholding: number;
  netPay: number;
  taxYear: SupportedTaxYear;
  withholdingMethod: OffCycleWithholdingMethod;
  appliedSupplementalRate: number | null;
  note: string;
};

export type OffCycleRunResult = {
  runId: number;
  runKind: OffCycleRunKind;
  payDate: string;
  taxYear: SupportedTaxYear;
  withholdingMethod: OffCycleWithholdingMethod;
  reason: string;
  grossTotal: number;
  netTotal: number;
  stubs: OffCyclePreviewStub[];
  ownerEmailStatus: "sent" | "skipped" | "failed";
};

export const OFF_CYCLE_KINDS: readonly OffCycleRunKind[] = [
  "bonus",
  "commission",
  "final_paycheck",
  "correction",
];

export function asOffCycleKind(value: unknown): OffCycleRunKind {
  if (value === "bonus" || value === "commission" || value === "final_paycheck" || value === "correction") {
    return value;
  }
  throw new HttpError(400, "Off-cycle run type must be bonus, commission, final_paycheck, or correction.");
}

export function asWithholdingMethod(value: unknown): OffCycleWithholdingMethod {
  return value === "flat_22" ? "flat_22" : "standard";
}

/**
 * Computes IRS supplemental flat-rate federal withholding (22% up to $1,000,000 YTD
 * supplemental wages, 37% on the portion exceeding $1,000,000) using the resolved tax year's table.
 */
export function calculateSupplementalFederalWithholding(input: {
  amount: number;
  ytdSupplementalWages?: number;
  taxYear: SupportedTaxYear;
}): { federal: number; effectiveRate: number; amountAt22: number; amountAt37: number } {
  const wages = Math.max(0, roundMoney(input.amount));
  if (wages <= 0) {
    return { federal: 0, effectiveRate: 0, amountAt22: 0, amountAt37: 0 };
  }
  const table = federalTaxTableForYear(input.taxYear);
  const ytd = Math.max(0, Number(input.ytdSupplementalWages ?? 0));
  const threshold = table.supplementalHighThreshold; // $1,000,000
  const roomAt22 = Math.max(0, threshold - ytd);
  const amountAt22 = roundMoney(Math.min(wages, roomAt22));
  const amountAt37 = roundMoney(Math.max(0, wages - amountAt22));
  const federal = roundMoney(amountAt22 * table.supplementalRate + amountAt37 * table.supplementalHighRate);
  const effectiveRate = wages > 0 ? Math.round((federal / wages) * 10000) / 10000 : 0;
  return { federal, effectiveRate, amountAt22, amountAt37 };
}

async function loadEmployeeYtdForYear(companyId: number, employeeId: number, taxYear: SupportedTaxYear) {
  const yearStart = `${taxYear}-01-01`;
  const nextYearStart = `${taxYear + 1}-01-01`;
  const rows = await sql<{
    gross: string | number;
    supplemental: string | number;
  }>(
    `select coalesce(sum(s.gross_pay), 0) as gross,
            coalesce(sum(coalesce(s.bonus_pay, 0) + coalesce(s.commission_pay, 0)), 0) as supplemental
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where s.employee_id = $1
       and r.company_id = $2
       and r.status <> 'voided'
       and coalesce(r.pay_date::text, r.period_end::text) >= $3
       and coalesce(r.pay_date::text, r.period_end::text) < $4`,
    [employeeId, companyId, yearStart, nextYearStart],
  );
  const row = rows[0];
  return {
    ytdGross: Number(row?.gross ?? 0),
    ytdSupplemental: Number(row?.supplemental ?? 0),
  };
}

export async function previewOffCyclePayroll(input: {
  companyId: number;
  kind: OffCycleRunKind;
  payDate: string;
  withholdingMethod: OffCycleWithholdingMethod;
  items: OffCycleItemInput[];
}): Promise<{ taxYear: SupportedTaxYear; stubs: OffCyclePreviewStub[]; grossTotal: number; netTotal: number }> {
  if (!isIsoDate(input.payDate)) {
    throw new HttpError(400, "Custom pay date must be a valid YYYY-MM-DD date.");
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new HttpError(400, "Select at least one employee for the off-cycle run.");
  }
  const company = await getCompanyProfile(input.companyId);
  const frequency = asPayFrequency(company.pay_schedule);
  const taxYear = resolveTaxYear(input.payDate);

  const stubs: OffCyclePreviewStub[] = [];
  const seen = new Set<number>();

  for (const item of input.items) {
    const empId = Number(item.employeeId);
    if (!Number.isInteger(empId) || empId <= 0) {
      throw new HttpError(400, "Each off-cycle line requires a valid employee.");
    }
    if (seen.has(empId)) {
      throw new HttpError(400, "Each employee can appear only once per off-cycle run.");
    }
    seen.add(empId);

    const amount = roundMoney(Number(item.amount ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new HttpError(400, "Off-cycle pay amount must be greater than $0.");
    }

    const employee = await getEmployee(input.companyId, empId);
    if (!employee) {
      throw new HttpError(404, `Employee #${empId} was not found in this company.`);
    }

    const ytd = await loadEmployeeYtdForYear(input.companyId, empId, taxYear);
    const priorGross = employee.priorYtdYear === taxYear ? Number(employee.priorYtdGross ?? 0) : 0;
    const priorSs = employee.priorYtdYear === taxYear ? Number(employee.priorYtdSsWages ?? 0) : 0;
    const ytdSsWages = roundMoney(ytd.ytdGross + priorSs);
    const ytdMedicareWages = roundMoney(ytd.ytdGross + priorGross);

    const workerType: "w2" | "1099" = employee.workerType === "1099" ? "1099" : "w2";
    const taxState = employee.taxState || company.tax_state || "TX";

    const standardTax = calculatePayrollTax({
      taxableWages: amount,
      payFrequency: frequency,
      filingStatus: (employee.w4FilingStatus as "single" | "married" | "head_of_household") || "single",
      extraWithholding: employee.w4ExtraWithholding ?? 0,
      multipleJobs: employee.w4MultipleJobs ?? false,
      dependentsAmount: employee.w4DependentsAmount ?? 0,
      state: taxState,
      ytdSocialSecurityWages: ytdSsWages,
      ytdMedicareWages,
      workerType,
      taxYear,
      legacyRate: employee.flatWithholdingOverride ? employee.withholdingRate : undefined,
    });

    let federal = standardTax.federal;
    let appliedSupplementalRate: number | null = null;
    if (workerType === "w2" && input.withholdingMethod === "flat_22") {
      const supp = calculateSupplementalFederalWithholding({
        amount,
        ytdSupplementalWages: ytd.ytdSupplemental,
        taxYear,
      });
      federal = supp.federal;
      appliedSupplementalRate = supp.effectiveRate;
    }

    const state = standardTax.state;
    const socialSecurity = standardTax.socialSecurity;
    const medicare = standardTax.medicare;
    const additionalMedicare = standardTax.additionalMedicare;
    const withholding = roundMoney(federal + state + socialSecurity + medicare + additionalMedicare);
    const netPay = roundMoney(amount - withholding);

    const employeeName = `${employee.firstName} ${employee.lastName}`.trim();
    if (netPay < 0) {
      throw new HttpError(400, `Net pay for ${employeeName} cannot be negative.`);
    }

    stubs.push({
      employeeId: empId,
      employeeName,
      workerType,
      departmentId: employee.departmentId ?? null,
      worksiteId: employee.worksiteId ?? null,
      grossPay: amount,
      bonusPay: input.kind === "bonus" ? amount : 0,
      commissionPay: input.kind === "commission" ? amount : 0,
      regularPay: input.kind === "final_paycheck" || input.kind === "correction" ? amount : 0,
      federalWithholding: federal,
      stateWithholding: state,
      socialSecurity,
      medicare,
      additionalMedicare,
      withholding,
      netPay,
      taxYear,
      withholdingMethod: input.withholdingMethod,
      appliedSupplementalRate,
      note: String(item.note ?? "").trim().slice(0, 200),
    });
  }

  const grossTotal = roundMoney(stubs.reduce((s, x) => s + x.grossPay, 0));
  const netTotal = roundMoney(stubs.reduce((s, x) => s + x.netPay, 0));
  return { taxYear, stubs, grossTotal, netTotal };
}

export async function runOffCyclePayroll(input: {
  companyId: number;
  kind: OffCycleRunKind;
  payDate: string;
  withholdingMethod: OffCycleWithholdingMethod;
  reason?: string;
  items: OffCycleItemInput[];
  actorSub: string;
  actorEmail: string;
}): Promise<OffCycleRunResult> {
  await assertBillingAllowsPayroll(input.companyId);
  const company = await getCompanyProfile(input.companyId);
  if (company.require_2fa_payroll) {
    const { viewerHasMfa } = await import("./mfa-policy");
    if (!(await viewerHasMfa(input.actorSub))) {
      throw new HttpError(403, "This company requires two-factor authentication before payroll can run.");
    }
  }

  const frequency = asPayFrequency(company.pay_schedule);
  const reason = String(input.reason ?? "").trim().slice(0, 240);
  const preview = await previewOffCyclePayroll({
    companyId: input.companyId,
    kind: input.kind,
    payDate: input.payDate,
    withholdingMethod: input.withholdingMethod,
    items: input.items,
  });

  const inserted = await sql<{ id: number }>(
    `insert into pay_runs
      (company_id, period_start, period_end, pay_date, status, gross_total, net_total, pay_frequency, run_kind, off_cycle_reason, supplemental_method, tax_year)
     values ($1, $2, $3, $4, 'processed', $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      input.companyId,
      input.payDate,
      input.payDate,
      input.payDate,
      preview.grossTotal,
      preview.netTotal,
      frequency,
      input.kind,
      reason,
      input.withholdingMethod,
      preview.taxYear,
    ],
  );
  const runId = inserted[0].id;

  const values: unknown[] = [];
  const placeholders = preview.stubs.map((stub, idx) => {
    const o = idx * 24;
    values.push(
      runId,
      stub.employeeId,
      0, // regular_hours
      0, // overtime_hours
      0, // pay_rate
      stub.regularPay,
      0, // overtime_pay
      0, // tips
      stub.grossPay,
      stub.withholding,
      stub.netPay,
      stub.grossPay, // eligible_wages
      0, // retirement_rate
      0, // retirement_employee
      0, // retirement_employer
      stub.federalWithholding,
      stub.stateWithholding,
      stub.socialSecurity,
      stub.medicare,
      stub.additionalMedicare,
      stub.bonusPay,
      stub.commissionPay,
      stub.worksiteId,
      stub.departmentId,
    );
    return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}, $${o + 8}, $${o + 9}, $${o + 10}, $${o + 11}, $${o + 12}, $${o + 13}, $${o + 14}, $${o + 15}, $${o + 16}, $${o + 17}, $${o + 18}, $${o + 19}, $${o + 20}, $${o + 21}, $${o + 22}, $${o + 23}, $${o + 24})`;
  });

  await sql(
    `insert into pay_stubs
      (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer, federal_withholding, state_withholding, social_security, medicare, additional_medicare, bonus_pay, commission_pay, worksite_id, department_id)
     values ${placeholders.join(", ")}`,
    values,
  );

  for (const stub of preview.stubs) {
    if (stub.note) {
      await sql(
        "update pay_stubs set off_cycle_note = $1 where pay_run_id = $2 and employee_id = $3",
        [stub.note, runId, stub.employeeId],
      );
    }
    if (input.kind === "final_paycheck") {
      await sql(
        "update employees set include_in_final_pay = false, updated_at = now() where id = $1 and company_id = $2 and status = 'terminated' and include_in_final_pay = true",
        [stub.employeeId, input.companyId],
      );
    }
  }

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "off_cycle_run",
    entityType: "payroll",
    entityId: runId,
    newValues: {
      kind: input.kind,
      payDate: input.payDate,
      taxYear: preview.taxYear,
      withholdingMethod: input.withholdingMethod,
      grossTotal: preview.grossTotal,
      netTotal: preview.netTotal,
      employeeCount: preview.stubs.length,
      reason,
    },
  });

  let ownerEmailStatus: "sent" | "skipped" | "failed" = "skipped";
  try {
    const { sendOwnerPayrollReportsEmail } = await import("./owner-payroll-reports-email");
    const emailRes = await sendOwnerPayrollReportsEmail({
      companyId: input.companyId,
      runId,
      trigger: "automatic",
      actorSub: input.actorSub,
      actorEmail: input.actorEmail,
    });
    ownerEmailStatus = emailRes.status;
  } catch (error) {
    ownerEmailStatus = "failed";
    console.error("Owner off-cycle payroll report email failed", {
      runId,
      detail: error instanceof Error ? error.message.slice(0, 180) : "unknown",
    });
  }

  return {
    runId,
    runKind: input.kind,
    payDate: input.payDate,
    taxYear: preview.taxYear,
    withholdingMethod: input.withholdingMethod,
    reason,
    grossTotal: preview.grossTotal,
    netTotal: preview.netTotal,
    stubs: preview.stubs,
    ownerEmailStatus,
  };
}
