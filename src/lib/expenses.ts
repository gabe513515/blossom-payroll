import { writeAudit } from "./audit";
import { businessToday, isIsoDate } from "./dates";
import { sql } from "./db";
import { HttpError, optionalString, requiredString } from "./validate";

export type ExpenseKind = "expense" | "mileage";
export type ExpenseStatus = "pending" | "approved" | "denied" | "paid";

export type IrsMileageRateInfo = {
  taxYear: number;
  ratePerMile: number;
  centsPerMile: number;
  label: string;
  effectiveRange: string;
  notice: string;
  sourceUrl: string;
};

/**
 * Official IRS Standard Business Mileage Rates:
 * - 2027: 76.5 cents/mile ($0.765) effective Jan 1, 2027 — IRS IR-2026-155 (Dec. 28, 2026)
 *   https://www.irs.gov/newsroom/irs-sets-an-increase-in-the-business-standard-mileage-rate-to-76-point-5-cents-per-mile-for-2027
 * - 2026 H2 (Jul 1 - Dec 31, 2026): 76.0 cents/mile ($0.76) — IRS IR-2026-29
 * - 2026 H1 (Jan 1 - Jun 30, 2026): 72.5 cents/mile ($0.725) — IRS IR-2025-128
 */
export const IRS_2027_BUSINESS_MILEAGE_RATE: IrsMileageRateInfo = {
  taxYear: 2027,
  ratePerMile: 0.765,
  centsPerMile: 76.5,
  label: "2027 IRS Standard Business Mileage Rate",
  effectiveRange: "Jan 1, 2027 – Dec 31, 2027",
  notice: "IR-2026-155",
  sourceUrl:
    "https://www.irs.gov/newsroom/irs-sets-an-increase-in-the-business-standard-mileage-rate-to-76-point-5-cents-per-mile-for-2027",
};

export function irsMileageRateForDate(isoDate?: string): IrsMileageRateInfo {
  const date = isoDate && isIsoDate(isoDate) ? isoDate : businessToday();
  if (date >= "2027-01-01") {
    return IRS_2027_BUSINESS_MILEAGE_RATE;
  }
  if (date >= "2026-07-01") {
    return {
      taxYear: 2026,
      ratePerMile: 0.76,
      centsPerMile: 76,
      label: "2026 IRS Standard Business Mileage Rate (Jul–Dec 2026)",
      effectiveRange: "Jul 1, 2026 – Dec 31, 2026",
      notice: "IR-2026-29",
      sourceUrl: "https://www.irs.gov/tax-professionals/standard-mileage-rates",
    };
  }
  return {
    taxYear: 2026,
    ratePerMile: 0.725,
    centsPerMile: 72.5,
    label: "2026 IRS Standard Business Mileage Rate (Jan–Jun 2026)",
    effectiveRange: "Jan 1, 2026 – Jun 30, 2026",
    notice: "IR-2025-128",
    sourceUrl: "https://www.irs.gov/tax-professionals/standard-mileage-rates",
  };
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type ExpenseReimbursement = {
  id: number;
  companyId: number;
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  kind: ExpenseKind;
  category: string;
  description: string;
  expenseDate: string;
  miles: number | null;
  mileageRate: number | null;
  mileageRateSource: string;
  amount: number;
  receiptNote: string;
  status: ExpenseStatus;
  reviewedByEmail: string;
  reviewedAt: string | null;
  reviewNote: string;
  payRunId: number | null;
  paidAt: string | null;
  createdAt: string;
};

type RawExpenseRow = {
  id: number;
  company_id: number;
  employee_id: number;
  employee_name: string;
  employee_email: string;
  kind: string;
  category: string;
  description: string;
  expense_date: string;
  miles: string | number | null;
  mileage_rate: string | number | null;
  mileage_rate_source: string;
  amount: string | number;
  receipt_note: string;
  status: string;
  reviewed_by_email: string;
  reviewed_at: string | null;
  review_note: string;
  pay_run_id: number | null;
  paid_at: string | null;
  created_at: string;
};

function mapExpense(row: RawExpenseRow): ExpenseReimbursement {
  const status = (["pending", "approved", "denied", "paid"].includes(row.status)
    ? row.status
    : "pending") as ExpenseStatus;
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    employeeId: Number(row.employee_id),
    employeeName: row.employee_name,
    employeeEmail: row.employee_email,
    kind: row.kind === "mileage" ? "mileage" : "expense",
    category: row.category,
    description: row.description,
    expenseDate: String(row.expense_date).slice(0, 10),
    miles: row.miles == null ? null : Number(row.miles),
    mileageRate: row.mileage_rate == null ? null : Number(row.mileage_rate),
    mileageRateSource: row.mileage_rate_source ?? "",
    amount: roundMoney(Number(row.amount)),
    receiptNote: row.receipt_note ?? "",
    status,
    reviewedByEmail: row.reviewed_by_email ?? "",
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewNote: row.review_note ?? "",
    payRunId: row.pay_run_id == null ? null : Number(row.pay_run_id),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    createdAt: String(row.created_at),
  };
}

export async function listExpenseReimbursements(input: {
  companyId: number;
  employeeId?: number;
}): Promise<ExpenseReimbursement[]> {
  const rows =
    input.employeeId != null
      ? await sql<RawExpenseRow>(
          `select r.id, r.company_id, r.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
                  r.kind, r.category, r.description, r.expense_date::text as expense_date,
                  r.miles, r.mileage_rate, r.mileage_rate_source, r.amount, r.receipt_note,
                  r.status, r.reviewed_by_email, r.reviewed_at::text as reviewed_at, r.review_note,
                  r.pay_run_id, r.paid_at::text as paid_at, r.created_at::text as created_at
           from expense_reimbursements r
           join employees e on e.id = r.employee_id
           where r.company_id = $1 and r.employee_id = $2
           order by r.id desc`,
          [input.companyId, input.employeeId],
        )
      : await sql<RawExpenseRow>(
          `select r.id, r.company_id, r.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
                  r.kind, r.category, r.description, r.expense_date::text as expense_date,
                  r.miles, r.mileage_rate, r.mileage_rate_source, r.amount, r.receipt_note,
                  r.status, r.reviewed_by_email, r.reviewed_at::text as reviewed_at, r.review_note,
                  r.pay_run_id, r.paid_at::text as paid_at, r.created_at::text as created_at
           from expense_reimbursements r
           join employees e on e.id = r.employee_id
           where r.company_id = $1
           order by r.id desc`,
          [input.companyId],
        );
  return rows.map(mapExpense);
}

export async function getExpenseReimbursement(
  companyId: number,
  id: number,
): Promise<ExpenseReimbursement | null> {
  const rows = await sql<RawExpenseRow>(
    `select r.id, r.company_id, r.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
            r.kind, r.category, r.description, r.expense_date::text as expense_date,
            r.miles, r.mileage_rate, r.mileage_rate_source, r.amount, r.receipt_note,
            r.status, r.reviewed_by_email, r.reviewed_at::text as reviewed_at, r.review_note,
            r.pay_run_id, r.paid_at::text as paid_at, r.created_at::text as created_at
     from expense_reimbursements r
     join employees e on e.id = r.employee_id
     where r.company_id = $1 and r.id = $2`,
    [companyId, id],
  );
  return rows[0] ? mapExpense(rows[0]) : null;
}

export async function submitExpenseReimbursement(input: {
  companyId: number;
  employeeId: number;
  kind: ExpenseKind;
  category?: string;
  description: string;
  expenseDate?: string;
  amount?: number;
  miles?: number;
  receiptNote?: string;
  actorSub: string;
  actorEmail: string;
}): Promise<ExpenseReimbursement> {
  if (input.kind !== "expense" && input.kind !== "mileage") {
    throw new HttpError(400, "Kind must be expense or mileage.");
  }
  const emp = await sql<{ id: number }>(
    "select id from employees where id = $1 and company_id = $2",
    [input.employeeId, input.companyId],
  );
  if (!emp[0]) throw new HttpError(404, "Employee was not found in this company.");

  const description = requiredString(input.description, "Description", 240);
  const expenseDate = input.expenseDate && isIsoDate(input.expenseDate) ? input.expenseDate : businessToday();
  const category = optionalString(input.category, "Category", 60) || (input.kind === "mileage" ? "Business Mileage" : "General");
  const receiptNote = optionalString(input.receiptNote, "Receipt note", 240);

  let miles: number | null = null;
  let mileageRate: number | null = null;
  let mileageRateSource = "";
  let amount = 0;

  if (input.kind === "mileage") {
    const parsedMiles = Number(input.miles);
    if (!Number.isFinite(parsedMiles) || parsedMiles <= 0 || parsedMiles > 50000) {
      throw new HttpError(400, "Miles must be a positive number up to 50,000.");
    }
    const rateInfo = irsMileageRateForDate(expenseDate);
    miles = roundMoney(parsedMiles);
    mileageRate = rateInfo.ratePerMile;
    mileageRateSource = `${rateInfo.notice} (${rateInfo.sourceUrl})`;
    amount = roundMoney(miles * mileageRate);
    if (amount <= 0) throw new HttpError(400, "Calculated mileage reimbursement must be greater than $0.");
  } else {
    const parsedAmount = Number(input.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 100000) {
      throw new HttpError(400, "Amount must be a positive dollar amount up to $100,000.");
    }
    amount = roundMoney(parsedAmount);
  }

  const inserted = await sql<{ id: number }>(
    `insert into expense_reimbursements
       (company_id, employee_id, kind, category, description, expense_date, miles, mileage_rate, mileage_rate_source, amount, receipt_note, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending')
     returning id`,
    [
      input.companyId,
      input.employeeId,
      input.kind,
      category,
      description,
      expenseDate,
      miles,
      mileageRate,
      mileageRateSource,
      amount,
      receiptNote,
    ],
  );
  const id = Number(inserted[0].id);

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "expense_submitted",
    entityType: "expense_reimbursement",
    entityId: id,
    newValues: { employeeId: input.employeeId, kind: input.kind, amount, miles, mileageRate, expenseDate },
  });

  const created = await getExpenseReimbursement(input.companyId, id);
  if (!created) throw new HttpError(500, "Failed to load submitted expense.");
  return created;
}

export async function reviewExpenseReimbursement(input: {
  companyId: number;
  id: number;
  decision: "approved" | "denied";
  reviewNote?: string;
  actorSub: string;
  actorEmail: string;
}): Promise<ExpenseReimbursement> {
  if (input.decision !== "approved" && input.decision !== "denied") {
    throw new HttpError(400, "Decision must be approved or denied.");
  }
  const existing = await getExpenseReimbursement(input.companyId, input.id);
  if (!existing) throw new HttpError(404, "Expense claim was not found.");
  if (existing.status === "paid") {
    throw new HttpError(409, "Paid reimbursements cannot be changed.");
  }

  const reviewNote = optionalString(input.reviewNote, "Review note", 240);
  await sql(
    `update expense_reimbursements
     set status = $1,
         reviewed_by_sub = $2,
         reviewed_by_email = $3,
         reviewed_at = now(),
         review_note = $4
     where id = $5 and company_id = $6`,
    [input.decision, input.actorSub, input.actorEmail, reviewNote, existing.id, input.companyId],
  );

  // Notify employee in-app inbox
  await sql(
    `insert into employee_alerts (company_id, employee_id, from_name, subject, alert_type, detail)
     values ($1, $2, $3, $4, 'Expense', $5)`,
    [
      input.companyId,
      existing.employeeId,
      input.actorEmail || "Manager",
      input.decision === "approved"
        ? `Expense Approved ($${existing.amount.toFixed(2)})`
        : `Expense Denied ($${existing.amount.toFixed(2)})`,
      input.decision === "approved"
        ? `Your ${existing.kind} claim ("${existing.description}") for $${existing.amount.toFixed(2)} was approved and will be included as a non-taxable reimbursement in the next payroll run.`
        : `Your ${existing.kind} claim ("${existing.description}") for $${existing.amount.toFixed(2)} was denied.${reviewNote ? ` Note: ${reviewNote}` : ""}`,
    ],
  );

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: input.decision === "approved" ? "expense_approved" : "expense_denied",
    entityType: "expense_reimbursement",
    entityId: existing.id,
    oldValues: { status: existing.status },
    newValues: { status: input.decision, reviewNote, amount: existing.amount },
  });

  const updated = await getExpenseReimbursement(input.companyId, existing.id);
  if (!updated) throw new HttpError(500, "Failed to load updated expense.");
  return updated;
}

/**
 * Returns approved, unpaid non-taxable expense reimbursements grouped by employee_id
 * so payroll preview and payroll runs include them automatically.
 */
export async function approvedUnpaidReimbursementsByEmployee(
  companyId: number,
): Promise<Map<number, number>> {
  const rows = await sql<{ employee_id: number; total_amount: string | number }>(
    `select employee_id, sum(amount) as total_amount
     from expense_reimbursements
     where company_id = $1 and status = 'approved' and pay_run_id is null
     group by employee_id`,
    [companyId],
  );
  const byEmployee = new Map<number, number>();
  for (const row of rows) {
    const total = roundMoney(Number(row.total_amount ?? 0));
    if (total > 0) byEmployee.set(Number(row.employee_id), total);
  }
  return byEmployee;
}

/**
 * Marks approved, unpaid expense reimbursements as paid when a payroll run completes.
 */
export async function markApprovedReimbursementsPaid(
  companyId: number,
  payRunId: number,
  employeeIds: number[],
): Promise<number> {
  if (employeeIds.length === 0) return 0;
  let updatedCount = 0;
  for (const empId of employeeIds) {
    const rows = await sql<{ id: number }>(
      `update expense_reimbursements
       set status = 'paid', pay_run_id = $1, paid_at = now()
       where company_id = $2 and employee_id = $3 and status = 'approved' and pay_run_id is null
       returning id`,
      [payRunId, companyId, empId],
    );
    updatedCount += rows.length;
  }
  return updatedCount;
}
