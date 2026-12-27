import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { sendOwnerPayrollReportsEmail } from "@/lib/owner-payroll-reports-email";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Manually re-email every payroll report for a completed run to the company owner's account email. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rawId = (await context.params).id;
    if (!/^\d{1,10}$/.test(rawId)) throw new HttpError(404, "Pay run was not found.");
    const runId = requiredId(rawId, "Pay run");

    const run = (
      await sql<{ id: number; status: string }>(
        "select id, status from pay_runs where id = $1 and company_id = $2",
        [runId, manager.companyId],
      )
    )[0];
    if (!run) throw new HttpError(404, "Pay run was not found.");
    if (run.status === "voided") throw new HttpError(400, "This payroll run was voided, so its reports cannot be emailed.");

    if (!(await rateLimit(clientKey(request, "payroll-email-reports"), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many report emails. Please wait a few minutes and try again.");
    }

    const result = await sendOwnerPayrollReportsEmail({
      companyId: manager.companyId,
      runId,
      trigger: "manual",
      actorSub: manager.sub,
      actorEmail: manager.email,
    });

    if (result.status === "sent") {
      return Response.json(
        { ok: true, ...result, message: "All payroll reports for this run were emailed to " + result.recipient + "." },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (result.status === "skipped" && !result.recipient) {
      return Response.json(
        { ok: false, ...result, error: "No company owner account email was found for this company." },
        { status: 409, headers: { "cache-control": "private, no-store" } },
      );
    }
    if (result.status === "skipped") {
      return Response.json(
        {
          ok: false,
          ...result,
          error: "Email delivery is not configured on this server yet, so the reports could not be emailed.",
        },
        { status: 503, headers: { "cache-control": "private, no-store" } },
      );
    }
    return Response.json(
      { ok: false, ...result, error: "The payroll reports email could not be delivered. Please try again shortly." },
      { status: 502, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
