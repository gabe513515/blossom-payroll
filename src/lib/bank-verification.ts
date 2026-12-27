import { randomInt } from "node:crypto";
import { decryptSecret, encryptSecret } from "./crypto-secret";
import { sql } from "./db";
import { HttpError } from "./validate";

export type BankVerificationStatus = "unverified" | "pending_verification" | "verified";

export async function startMicrodepositVerification(companyId: number, employeeId: number): Promise<{ status: BankVerificationStatus }> {
  const amountA = (randomInt(1, 99) / 100).toFixed(2);
  const amountB = (randomInt(1, 99) / 100).toFixed(2);
  await sql(
    `update employees
     set bank_verification_status = 'pending_verification',
         microdeposit_a = $1,
         microdeposit_b = $2,
         bank_verified_at = null,
         updated_at = now()
     where id = $3 and company_id = $4`,
    [encryptSecret(amountA), encryptSecret(amountB), employeeId, companyId],
  );
  return { status: "pending_verification" };
}

export async function confirmMicrodeposits(
  companyId: number,
  employeeId: number,
  first: string,
  second: string,
): Promise<{ status: BankVerificationStatus }> {
  const rows = await sql<{ microdeposit_a: string; microdeposit_b: string; bank_verification_status: string }>(
    "select microdeposit_a, microdeposit_b, bank_verification_status from employees where id = $1 and company_id = $2",
    [employeeId, companyId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Employee was not found.");
  const expected = [decryptSecret(row.microdeposit_a), decryptSecret(row.microdeposit_b)].map((value) => Number(value).toFixed(2)).sort();
  const given = [Number(first).toFixed(2), Number(second).toFixed(2)].sort();
  if (expected[0] !== given[0] || expected[1] !== given[1]) {
    throw new HttpError(400, "Those micro-deposit amounts do not match.");
  }
  await sql(
    `update employees
     set bank_verification_status = 'verified', bank_verified_at = now(), microdeposit_a = '', microdeposit_b = '', updated_at = now()
     where id = $1 and company_id = $2`,
    [employeeId, companyId],
  );
  return { status: "verified" };
}

export const ACH_RETURN_CODES: Record<string, string> = {
  R01: "Insufficient funds",
  R02: "Account closed",
  R03: "No account / unable to locate",
  R10: "Customer advises not authorized",
};

export async function recordAchReturn(input: {
  companyId: number;
  payRunId?: number | null;
  employeeId?: number | null;
  returnCode: string;
  amount: number;
  notes?: string;
}): Promise<void> {
  const code = input.returnCode.trim().toUpperCase();
  if (!ACH_RETURN_CODES[code]) throw new HttpError(400, "ACH return code must be R01, R02, R03, or R10.");
  await sql(
    `insert into ach_returns (company_id, pay_run_id, employee_id, return_code, amount, status, retry_at, notes)
     values ($1, $2, $3, $4, $5, 'open', $6, $7)`,
    [
      input.companyId,
      input.payRunId ?? null,
      input.employeeId ?? null,
      code,
      input.amount,
      new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      input.notes ?? ACH_RETURN_CODES[code],
    ],
  );
  if (code === "R01") {
    await sql("update companies set ach_funding_hold = true where id = $1", [input.companyId]);
    if (input.payRunId) {
      await sql("update pay_runs set funding_status = 'nsf_hold' where id = $1 and company_id = $2", [input.payRunId, input.companyId]);
    }
  }
}

export async function retryAchFunding(companyId: number, payRunId: number): Promise<void> {
  await sql("update companies set ach_funding_hold = false where id = $1", [companyId]);
  await sql("update pay_runs set funding_status = 'retry' where id = $1 and company_id = $2", [payRunId, companyId]);
  await sql("update ach_returns set status = 'retrying' where company_id = $1 and pay_run_id = $2 and status = 'open'", [companyId, payRunId]);
}

/** Plaid-ready hook: store a processor token later without changing the verification state machine. */
export function plaidReady(): boolean {
  return Boolean(process.env.PLAID_CLIENT_ID?.trim() && process.env.PLAID_SECRET?.trim());
}
