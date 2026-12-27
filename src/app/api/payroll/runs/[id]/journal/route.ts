import { requireManager } from "@/lib/access";
import { buildAccountingJournal, buildIifJournal, buildNetSuiteJournalCsv, buildQuickBooksCsv, buildXeroJournalCsv } from "@/lib/accounting-journal";
import { sql } from "@/lib/db";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const { id } = await context.params;
    const runId = requiredId(id, "Pay run");

    const runRows = await sql<{
      id: number;
      period_start: string;
      period_end: string;
      status: string;
    }>(
      "select id, period_start::text as period_start, period_end::text as period_end, status from pay_runs where id = $1 and company_id = $2",
      [runId, manager.companyId],
    );
    const run = runRows[0];
    if (!run) throw new HttpError(404, "Pay run was not found.");

    const stubs = await sql<{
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
      `select d.name as department_name,
              e.worker_type,
              s.gross_pay,
              s.net_pay,
              s.federal_withholding,
              s.state_withholding,
              s.social_security,
              s.medicare,
              s.withholding
       from pay_stubs s
       join employees e on e.id = s.employee_id
       left join departments d on d.id = e.department_id
       where s.pay_run_id = $1 and e.company_id = $2`,
      [runId, manager.companyId],
    );

    const journal = buildAccountingJournal({
      runId: run.id,
      periodStart: String(run.period_start).slice(0, 10),
      periodEnd: String(run.period_end).slice(0, 10),
      stubs: stubs.map((s) => ({
        departmentName: s.department_name || "General",
        workerType: s.worker_type || "w2",
        grossPay: Number(s.gross_pay ?? 0),
        netPay: Number(s.net_pay ?? 0),
        federalWithholding: Number(s.federal_withholding ?? 0),
        stateWithholding: Number(s.state_withholding ?? 0),
        employeeSocialSecurity: Number(s.social_security ?? 0),
        employeeMedicare: Number(s.medicare ?? 0),
        totalWithholding: Number(s.withholding ?? 0),
      })),
    });

    const format = new URL(request.url).searchParams.get("format")?.toLowerCase() ?? "csv";
    if (format === "qbo-iif" || format === "iif") {
      return new Response(buildIifJournal(journal), {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-qbo-journal-run-${run.id}.iif"`,
          "cache-control": "private, no-store",
        },
      });
    }
    if (format === "qbo-csv") {
      return new Response(buildQuickBooksCsv(journal), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-qbo-journal-run-${run.id}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    if (format === "xero") {
      return new Response(buildXeroJournalCsv(journal), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-xero-journal-run-${run.id}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    if (format === "netsuite") {
      return new Response(buildNetSuiteJournalCsv(journal), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-netsuite-journal-run-${run.id}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    return new Response(journal.csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="blossom-accounting-journal-run-${run.id}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
