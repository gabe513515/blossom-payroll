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
    const task = (
      await sql<{ id: number; title: string; employee_id: number; i9_status: string | null }>(
        `select t.id, t.title, t.employee_id, o.i9_status
         from onboarding_tasks t
         join employees e on e.id = t.employee_id
         left join employee_onboarding o on o.employee_id = e.id
         where t.id = $1 and e.company_id = $2`,
        [id, manager.companyId],
      )
    )[0];
    if (!task) throw new HttpError(404, "Onboarding task was not found.");
    if (task.title === "I-9 Verification") {
      if (body.done && task.i9_status !== "verified") {
        throw new HttpError(400, "Verify Form I-9 Section 2 before marking I-9 Verification complete.");
      }
      if (!body.done && task.i9_status === "verified") {
        throw new HttpError(400, "I-9 Verification stays complete after a manager verifies Form I-9.");
      }
    }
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
