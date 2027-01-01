import { requireManager } from "@/lib/access";
import { decryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { paydayFor } from "@/lib/payroll";
import { asPayFrequency } from "@/lib/pay-schedule";
import { buildPayrollCompletionGuide } from "@/lib/payroll-completion-guide";
import { federalDepositSummary } from "@/lib/tax-deposit";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rawId = (await context.params).id;
    if (!/^\d{1,10}$/.test(rawId)) throw new HttpError(404, "Pay run was not found.");
    const runId = requiredId(rawId, "Pay run");
    const runs = await sql<{ id: number; period_end: string; pay_date: string | null; status: string; pay_frequency: string | null }>(
      "select id, period_end::text as period_end, pay_date::text as pay_date, status, pay_frequency from pay_runs where id = $1 and company_id = $2",
      [runId, manager.companyId],
    );
    const run = runs[0];
    if (!run) throw new HttpError(404, "Pay run was not found.");
    const companies = await sql<{ payday_offset_days: number | string | null; ach_bank_routing: string | null }>(
      "select payday_offset_days, ach_bank_routing from companies where id = $1",
      [manager.companyId],
    );
    const company = companies[0];
    const offset = Number(company?.payday_offset_days ?? 5);
    const storedPayDate = run.pay_date ? String(run.pay_date) : "";
    const payDate = /^\d{4}-\d{2}-\d{2}/.test(storedPayDate)
      ? storedPayDate.slice(0, 10)
      : paydayFor(
          String(run.period_end).slice(0, 10),
          asPayFrequency(run.pay_frequency ?? "biweekly"),
          Number.isFinite(offset) ? offset : 5,
        );
    const deposit = await federalDepositSummary(manager.companyId, runId);
    const guide = buildPayrollCompletionGuide({
      runId,
      periodEnd: String(run.period_end).slice(0, 10),
      payDate,
      status: run.status,
      bankConfigured: Boolean(decryptSecret(company?.ach_bank_routing ?? "").trim()),
      federalDepositAmount: deposit.totalForm941Deposit,
      stateWithholding: deposit.stateWithholding,
      stateUnemployment: deposit.sutaEstimate ?? null,
    });
    return Response.json({ guide }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
