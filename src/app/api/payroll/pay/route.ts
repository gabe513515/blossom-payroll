import { requireManager } from "@/lib/access";
import { markPayrollPaid } from "@/lib/payroll-run";
import { requireStepUp } from "@/lib/step-up";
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
    const frequency = body.frequency == null ? undefined : payFrequency(body.frequency);
    await markPayrollPaid({
      companyId: manager.companyId,
      start,
      end,
      frequency,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
