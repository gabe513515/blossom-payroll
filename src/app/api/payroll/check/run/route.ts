import { requireManager, viewerJson } from "@/lib/access";
import { CHECK_SETUP_NOTE, isCheckConfigured, submitPayRunToCheck } from "@/lib/check-payroll";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, requiredDate, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const { requireStepUp } = await import("@/lib/step-up");
    await requireStepUp(request);
    if (!isCheckConfigured()) {
      return viewerJson({ error: CHECK_SETUP_NOTE, code: "check_not_configured", configured: false }, 503);
    }
    const body = asRecord(await request.json());
    let runId: number;
    if (body.runId != null) {
      runId = requiredId(body.runId, "Pay run");
    } else {
      const start = requiredDate(body.start, "Period start");
      const end = requiredDate(body.end, "Period end");
      const frequency = typeof body.frequency === "string" ? body.frequency : "";
      const row = (
        await sql<{ id: number }>(
          "select id from pay_runs where company_id = $1 and period_start = $2 and period_end = $3 " +
            "and ($4 = '' or pay_frequency = $4) order by id desc limit 1",
          [manager.companyId, start, end, frequency],
        )
      )[0];
      if (!row) throw new HttpError(404, "Run payroll for this period before submitting it to Check.");
      runId = Number(row.id);
    }
    const result = await submitPayRunToCheck({ companyId: manager.companyId, runId });
    return viewerJson({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
