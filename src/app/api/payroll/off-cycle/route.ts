import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { extractIdempotencyKey, withIdempotency } from "@/lib/idempotency";
import { addSupplemental, releaseSupplementalFromRun } from "@/lib/payroll-extras";
import { requireStepUp } from "@/lib/step-up";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const kind = body.kind === "commission" || body.kind === "reimbursement" ? body.kind : "bonus";
    await addSupplemental({
      companyId: manager.companyId,
      employeeId,
      kind,
      amount: Number(body.amount ?? 0),
      flat22: body.flat22 !== false && kind === "bonus",
    });
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "off_cycle_earning",
      entityType: "supplemental",
      entityId: employeeId,
      newValues: { kind, amount: Number(body.amount ?? 0) },
    });
    return viewerJson({ ok: true }, 201);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const runId = requiredId(body.runId, "Pay run");

    const idemKey = extractIdempotencyKey(request) ?? `void:${manager.companyId}:${runId}`;
    const execution = await withIdempotency({
      scope: "payroll_void",
      key: idemKey,
      ttlMs: 120_000,
      run: async () => {
        const run = (
          await sql<{ id: number; status: string }>(
            "select id, status from pay_runs where id = $1 and company_id = $2",
            [runId, manager.companyId],
          )
        )[0];
        if (!run) throw new HttpError(404, "Pay run was not found.");
        if (run.status === "voided") {
          return { status: 200, body: { ok: true, voidedRunId: runId, alreadyVoided: true } };
        }
        await sql(
          "update pay_runs set status = 'voided', voided_at = now(), run_kind = 'void', pay_frequency = $2 where id = $1",
          [runId, `void-${runId}`],
        );
        await releaseSupplementalFromRun(manager.companyId, runId).catch(() => undefined);
        await writeAudit({
          companyId: manager.companyId,
          actorSub: manager.sub,
          actorEmail: manager.email,
          action: "void",
          entityType: "payroll",
          entityId: runId,
        });
        return { status: 200, body: { ok: true, voidedRunId: runId, alreadyVoided: false } };
      },
    });
    return viewerJson(execution.body, execution.status);
  } catch (error) {
    return jsonError(error);
  }
}
