import { sql } from "./db";
import { roundMoney } from "./labor";
import { HttpError } from "./validate";

export type GarnishmentKind = "child_support" | "tax_levy" | "creditor" | "student_loan" | "bankruptcy";

export type GarnishmentOrder = {
  id: number;
  employeeId: number;
  kind: GarnishmentKind;
  caseId: string;
  payee: string;
  amount: number;
  percent: number;
  priority: number;
  supportingOthers: boolean;
  arrearsOver12Weeks: boolean;
  remainingBalance: number | null;
  active: boolean;
};

const KIND_PRIORITY: Record<GarnishmentKind, number> = {
  child_support: 10,
  bankruptcy: 20,
  tax_levy: 30,
  student_loan: 40,
  creditor: 50,
};

/** CCPA ordinary garnishment floor: 30 × federal minimum wage ($7.25) per workweek. */
export const CCPA_WEEKLY_FLOOR = 30 * 7.25;

export function ccpaProtectedEarnings(disposable: number, weeklyFloor = CCPA_WEEKLY_FLOOR): number {
  return Math.max(0, roundMoney(disposable - weeklyFloor));
}

export function ccpaCapPercent(order: Pick<GarnishmentOrder, "kind" | "supportingOthers" | "arrearsOver12Weeks">): number {
  if (order.kind === "child_support") {
    if (order.supportingOthers && order.arrearsOver12Weeks) return 0.55;
    if (order.supportingOthers) return 0.5;
    if (order.arrearsOver12Weeks) return 0.65;
    return 0.6;
  }
  if (order.kind === "tax_levy" || order.kind === "student_loan") return 0.15;
  return 0.25;
}

export function disposableIncome(gross: number, legallyRequired: number): number {
  return Math.max(0, roundMoney(gross - legallyRequired));
}

export function calculateGarnishments(
  orders: GarnishmentOrder[],
  disposable: number,
  options?: { weeklyFloor?: number },
): Array<{ order: GarnishmentOrder; amount: number }> {
  const active = orders.filter((order) => order.active).sort((a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind] || a.priority - b.priority);
  let remaining = Math.max(0, disposable);
  const result: Array<{ order: GarnishmentOrder; amount: number }> = [];
  const weeklyFloor = options?.weeklyFloor ?? CCPA_WEEKLY_FLOOR;
  for (const order of active) {
    if (remaining <= 0) {
      result.push({ order, amount: 0 });
      continue;
    }
    const percentCap = roundMoney(disposable * ccpaCapPercent(order));
    const ordinaryHeadroom =
      order.kind === "creditor" || order.kind === "student_loan"
        ? Math.min(percentCap, ccpaProtectedEarnings(disposable, weeklyFloor))
        : percentCap;
    const alreadyTaken = roundMoney(disposable - remaining);
    const cap = Math.max(0, roundMoney(ordinaryHeadroom - (order.kind === "creditor" ? alreadyTaken : 0)));
    const requested = order.amount > 0 ? order.amount : roundMoney(disposable * (order.percent > 1 ? order.percent / 100 : order.percent));
    let amount = Math.min(remaining, cap, requested > 0 ? requested : cap);
    if (order.remainingBalance != null) amount = Math.min(amount, Math.max(0, order.remainingBalance));
    amount = roundMoney(Math.max(0, amount));
    remaining = roundMoney(remaining - amount);
    result.push({ order, amount });
  }
  return result;
}

function num(value: string | number | null | undefined, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function listGarnishments(companyId: number, employeeId?: number): Promise<GarnishmentOrder[]> {
  const rows = await sql<{
    id: number;
    employee_id: number;
    kind: string;
    case_id: string;
    payee: string;
    amount: string | number;
    percent: string | number;
    priority: number;
    supporting_others: boolean | number;
    arrears_over_12_weeks: boolean | number;
    remaining_balance: string | number | null;
    active: boolean | number;
  }>(
    `select id, employee_id, kind, case_id, payee, amount, percent, priority, supporting_others, arrears_over_12_weeks, remaining_balance, active
     from wage_garnishments
     where company_id = $1 and ($2::int is null or employee_id = $2)
     order by priority, id`,
    [companyId, employeeId ?? null],
  );
  return rows.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    kind: (["child_support", "tax_levy", "creditor", "student_loan", "bankruptcy"].includes(row.kind) ? row.kind : "creditor") as GarnishmentKind,
    caseId: row.case_id,
    payee: row.payee,
    amount: num(row.amount),
    percent: num(row.percent),
    priority: Number(row.priority),
    supportingOthers: row.supporting_others === true || row.supporting_others === 1,
    arrearsOver12Weeks: row.arrears_over_12_weeks === true || row.arrears_over_12_weeks === 1,
    remainingBalance: row.remaining_balance == null ? null : num(row.remaining_balance),
    active: row.active === true || row.active === 1,
  }));
}

export async function saveGarnishment(companyId: number, input: Partial<GarnishmentOrder> & { employeeId: number; kind: string }): Promise<GarnishmentOrder> {
  const kind = input.kind as GarnishmentKind;
  if (!KIND_PRIORITY[kind]) throw new HttpError(400, "Garnishment type is invalid.");
  const { assertEmployeeInCompany } = await import("./tenant");
  await assertEmployeeInCompany(companyId, input.employeeId);
  if (input.id) {
    await sql(
      `update wage_garnishments
       set kind = $1, case_id = $2, payee = $3, amount = $4, percent = $5, priority = $6,
           supporting_others = $7, arrears_over_12_weeks = $8, remaining_balance = $9, active = $10
       where id = $11 and company_id = $12`,
      [
        kind,
        input.caseId ?? "",
        input.payee ?? "",
        input.amount ?? 0,
        input.percent ?? 0,
        input.priority ?? KIND_PRIORITY[kind],
        Boolean(input.supportingOthers),
        Boolean(input.arrearsOver12Weeks),
        input.remainingBalance ?? null,
        input.active !== false,
        input.id,
        companyId,
      ],
    );
  } else {
    await sql(
      `insert into wage_garnishments
        (company_id, employee_id, kind, case_id, payee, amount, percent, priority, supporting_others, arrears_over_12_weeks, remaining_balance, active)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)`,
      [
        companyId,
        input.employeeId,
        kind,
        input.caseId ?? "",
        input.payee ?? "",
        input.amount ?? 0,
        input.percent ?? 0,
        input.priority ?? KIND_PRIORITY[kind],
        Boolean(input.supportingOthers),
        Boolean(input.arrearsOver12Weeks),
        input.remainingBalance ?? null,
      ],
    );
  }
  const list = await listGarnishments(companyId, input.employeeId);
  return list[list.length - 1];
}

export async function recordGarnishmentRemittances(
  companyId: number,
  payRunId: number,
  rows: Array<{ garnishmentId: number; amount: number; agency: string }>,
): Promise<void> {
  for (const row of rows) {
    if (row.amount <= 0) continue;
    await sql(
      `insert into garnishment_remittances (company_id, garnishment_id, pay_run_id, amount, agency)
       values ($1, $2, $3, $4, $5)`,
      [companyId, row.garnishmentId, payRunId, row.amount, row.agency],
    );
    await sql(
      `update wage_garnishments
       set remaining_balance = case when remaining_balance is null then null else remaining_balance - $1 end
       where id = $2 and company_id = $3`,
      [row.amount, row.garnishmentId, companyId],
    );
  }
}
