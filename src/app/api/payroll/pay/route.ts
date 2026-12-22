import { requireManager } from "@/lib/access";
import { markPayrollPaid } from "@/lib/payroll-run";
import { asRecord, jsonError, requiredDate } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const start = requiredDate(body.start, "Period start");
    const end = requiredDate(body.end, "Period end");
    await markPayrollPaid({
      companyId: manager.companyId,
      start,
      end,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
