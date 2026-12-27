import { requireManager, viewerJson } from "@/lib/access";
import { recordAchReturn, retryAchFunding } from "@/lib/bank-verification";
import { sql } from "@/lib/db";
import { asRecord, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rows = await sql(
      `select id, pay_run_id as "payRunId", employee_id as "employeeId", return_code as "returnCode",
              amount, status, retry_at as "retryAt", notes, created_at as "createdAt"
       from ach_returns where company_id = $1 order by id desc`,
      [manager.companyId],
    );
    return viewerJson({ returns: rows });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    if (body.action === "retry") {
      await retryAchFunding(manager.companyId, requiredId(body.payRunId, "Pay run"));
      return viewerJson({ ok: true });
    }
    await recordAchReturn({
      companyId: manager.companyId,
      payRunId: body.payRunId ? requiredId(body.payRunId, "Pay run") : null,
      employeeId: body.employeeId ? requiredId(body.employeeId, "Employee") : null,
      returnCode: String(body.returnCode ?? ""),
      amount: Number(body.amount ?? 0),
      notes: String(body.notes ?? ""),
    });
    return viewerJson({ ok: true }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
