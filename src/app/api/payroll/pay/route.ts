import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, requiredDate } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const start = requiredDate(body.start, "Period start");
    const end = requiredDate(body.end, "Period end");
    const updated = await sql<{ id: number }>(
      `update pay_runs
       set status = 'paid', paid_at = now()
       where company_id = $1 and period_start = $2 and period_end = $3 and status = 'processed'
       returning id`,
      [manager.companyId, start, end],
    );
    if (!updated[0]) throw new HttpError(400, "Run payroll for this period before marking it paid.");
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
