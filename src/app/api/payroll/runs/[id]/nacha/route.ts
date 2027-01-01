import { requireManager } from "@/lib/access";
import { decryptSecret } from "@/lib/crypto-secret";
import { decryptedBank } from "@/lib/queries";
import { sql } from "@/lib/db";
import { buildNachaFile, isValidAbaRouting, NachaError, normalizeEin, type NachaEntry } from "@/lib/nacha";
import { requireStepUp } from "@/lib/step-up";
import { writeSecurityEvent } from "@/lib/security-events";
import { asPayFrequency } from "@/lib/pay-schedule";
import { paydayFor } from "@/lib/payroll";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RunRow = { id: number; period_end: string; pay_date: string | null; pay_frequency: string };
type CompanyRow = { name: string; ein: string; ach_bank_routing: string; ach_bank_name: string };
type StubRow = {
  employee_id: number;
  employee_name: string;
  net_pay: string | number;
  bank_routing: string;
  bank_account: string;
  bank_account_type: string;
};

function jsonProblem(status: number, error: string, extra: Record<string, unknown> = {}): Response {
  return Response.json({ error, ...extra }, { status, headers: { "cache-control": "private, no-store" } });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const rawId = (await context.params).id;
    if (!/^\d{1,10}$/.test(rawId)) throw new HttpError(404, "Pay run was not found.");
    const runId = requiredId(rawId, "Pay run");

    const run = (
      await sql<RunRow>(
        `select id, period_end::text as period_end, pay_date::text as pay_date, pay_frequency
         from pay_runs where id = $1 and company_id = $2`,
        [runId, manager.companyId],
      )
    )[0];
    if (!run) throw new HttpError(404, "Pay run was not found.");

    const company = (
      await sql<CompanyRow>(
        "select name, ein, ach_bank_routing, ach_bank_name from companies where id = $1",
        [manager.companyId],
      )
    )[0];
    if (!company) throw new HttpError(404, "Company was not found.");

    // Optional query overrides (not saved): ?routing=&ein=&bankName=&companyName=&effectiveDate=
    const url = new URL(request.url);
    const bankRouting = (url.searchParams.get("routing") ?? decryptSecret(company.ach_bank_routing ?? "")).replace(/\s/g, "");
    const ein = normalizeEin(url.searchParams.get("ein") ?? decryptSecret(company.ein ?? ""));
    const bankName = url.searchParams.get("bankName") ?? company.ach_bank_name ?? "";
    const companyName = url.searchParams.get("companyName") ?? company.name;

    const missing: string[] = [];
    if (!isValidAbaRouting(bankRouting)) missing.push("your company's bank routing number");
    if (!/^\d{9}$/.test(ein)) missing.push("your company's EIN");
    if (missing.length > 0) {
      return jsonProblem(
        400,
        `Add ${missing.join(" and ")} in Bank ACH settings on the Payroll page before downloading the bank ACH file.`,
        { code: "company_ach_settings_required", missing },
      );
    }

    const effectiveParam = url.searchParams.get("effectiveDate") ?? "";
    const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveParam)
      ? effectiveParam
      : run.pay_date && /^\d{4}-\d{2}-\d{2}/.test(run.pay_date)
        ? run.pay_date.slice(0, 10)
        : paydayFor(run.period_end.slice(0, 10), asPayFrequency(run.pay_frequency));

    const stubs = await sql<StubRow>(
      `select s.employee_id, e.first_name || ' ' || e.last_name as employee_name, s.net_pay,
              e.bank_routing, e.bank_account, e.bank_account_type
       from pay_stubs s
       join employees e on e.id = s.employee_id
       where s.pay_run_id = $1 and e.company_id = $2
       order by e.last_name, e.first_name, e.id`,
      [runId, manager.companyId],
    );
    const entries: NachaEntry[] = stubs.map((stub) => {
      const bank = decryptedBank({ bank_routing: stub.bank_routing ?? "", bank_account: stub.bank_account ?? "" });
      return {
        employeeId: stub.employee_id,
        name: stub.employee_name,
        routing: bank.routing,
        account: bank.account,
        accountType: stub.bank_account_type ?? "checking",
        netPay: Number(stub.net_pay),
      };
    });

    let file;
    try {
      file = buildNachaFile({
        origin: { bankRouting, bankName, companyName, ein },
        entries,
        effectiveDate,
      });
    } catch (error) {
      if (error instanceof NachaError) return jsonProblem(400, error.message, { code: "no_direct_deposit" });
      throw error;
    }

    await writeSecurityEvent({ kind: "nacha_export", actorEmail: manager.email, request, detail: { runId } });
    return new Response(file.content, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "content-disposition": `attachment; filename="blossom-payroll-${runId}.ach"`,
        "cache-control": "private, no-store",
        "x-ach-entries": String(file.entryCount),
        "x-ach-skipped": String(file.skipped.length),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
