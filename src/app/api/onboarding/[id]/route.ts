import { requireHiring } from "@/lib/access";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Task");
    const body = asRecord(await request.json());
    if (typeof body.done !== "boolean") throw new HttpError(400, "Done must be true or false.");
    const updated = await sql<{ id: number }>(
      `update onboarding_tasks t
       set done = $1
       from employees e
       where t.id = $2 and t.employee_id = e.id and e.company_id = $3
       returning t.id`,
      [body.done, id, manager.companyId],
    );
    if (!updated[0]) throw new HttpError(404, "Onboarding task was not found.");
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
