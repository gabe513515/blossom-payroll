import { sql } from "./db";
import { roundMoney } from "./labor";
import { calculatePayrollTax } from "./tax";
import type { PayFrequency } from "./types";
import { HttpError } from "./validate";

export const SUPPLEMENTAL_FLAT_RATE = 0.22;

export function supplementalFederalTax(amount: number, useFlat22: boolean, fallback: number): number {
  if (amount <= 0) return 0;
  if (useFlat22) return roundMoney(amount * SUPPLEMENTAL_FLAT_RATE);
  return fallback;
}

export async function listSupplemental(companyId: number, employeeId?: number) {
  return sql<{ id: number; employee_id: number; kind: string; amount: string | number; supplemental_flat_22: boolean | number }>(
    `select id, employee_id, kind, amount, supplemental_flat_22
     from supplemental_earnings
     where company_id = $1 and pay_run_id is null and ($2::int is null or employee_id = $2)`,
    [companyId, employeeId ?? null],
  );
}

export async function addSupplemental(input: {
  companyId: number;
  employeeId: number;
  kind: "bonus" | "commission" | "reimbursement";
  amount: number;
  flat22?: boolean;
}): Promise<void> {
  if (input.amount <= 0) throw new HttpError(400, "Supplemental amount must be greater than 0.");
  await sql(
    `insert into supplemental_earnings (company_id, employee_id, kind, amount, supplemental_flat_22)
     values ($1, $2, $3, $4, $5)`,
    [input.companyId, input.employeeId, input.kind, input.amount, Boolean(input.flat22)],
  );
}

export async function listPayRates(companyId: number, employeeId: number) {
  return sql<{ id: number; job_code: string; label: string; hourly_rate: string | number }>(
    "select id, job_code, label, hourly_rate from employee_pay_rates where company_id = $1 and employee_id = $2 order by id",
    [companyId, employeeId],
  );
}

export async function addPayRate(companyId: number, employeeId: number, jobCode: string, label: string, hourlyRate: number) {
  if (hourlyRate <= 0) throw new HttpError(400, "Pay rate must be greater than 0.");
  await sql(
    "insert into employee_pay_rates (company_id, employee_id, job_code, label, hourly_rate) values ($1, $2, $3, $4, $5)",
    [companyId, employeeId, jobCode, label, hourlyRate],
  );
}

export function bonusTaxPreview(amount: number, frequency: PayFrequency, state: string) {
  const tax = calculatePayrollTax({ taxableWages: amount, payFrequency: frequency, state });
  return { ...tax, federal: supplementalFederalTax(amount, true, tax.federal) };
}
