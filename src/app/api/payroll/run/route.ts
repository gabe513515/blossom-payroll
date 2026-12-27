import { requireManager } from "@/lib/access";
import { recordPayrollApproval, requirePayrollCertification } from "@/lib/compliance";
import { extractIdempotencyKey, fingerprintPayload, withIdempotency } from "@/lib/idempotency";
import { runPayrollForCompany } from "@/lib/payroll-run";
import { requireStepUp } from "@/lib/step-up";
import { writeSecurityEvent } from "@/lib/security-events";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile } from "@/lib/queries";
import { asRecord, jsonError, payFrequency, requiredDate } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const start = requiredDate(body.start, "Period start");
    const end = requiredDate(body.end, "Period end");
    const company = await getCompanyProfile(manager.companyId);
    const schedule = asPayFrequency(company.pay_schedule);
    const frequency = body.frequency == null ? schedule : payFrequency(body.frequency);
    const signOffName = requirePayrollCertification(body, manager.name);

    const idemKey =
      extractIdempotencyKey(request) ??
      `run:${manager.companyId}:${start}:${end}:${frequency}:${fingerprintPayload({ signOffName })}`;

    const execution = await withIdempotency({
      scope: "payroll_run",
      key: idemKey,
      ttlMs: 120_000,
      run: async () => {
        const result = await runPayrollForCompany({
          companyId: manager.companyId,
          start,
          end,
          frequency,
          actorSub: manager.sub,
          actorEmail: manager.email,
        });
        await recordPayrollApproval({
          viewer: manager,
          payRunId: result.runId,
          start,
          end,
          signOffName,
          grossTotal: result.grossTotal,
          netTotal: result.netTotal,
        });
        await writeSecurityEvent({ kind: "payroll_run", actorEmail: manager.email, request, detail: result });
        return { status: 200, body: { ok: true, ...result } };
      },
    });
    return Response.json(execution.body, {
      status: execution.status,
      headers: execution.replayed ? { "x-idempotent-replay": "true" } : undefined,
    });
  } catch (error) {
    return jsonError(error);
  }
}
