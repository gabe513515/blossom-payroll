import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { getPolicy } from "@/lib/queries";
import { asRecord, HttpError, jsonError, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Policy");
    const existing = await getPolicy(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Policy was not found.");
    const body = asRecord(await request.json());
    await sql(
      `update policies
       set title = $1, category = $2, summary = $3, body = $4, updated_at = now()
       where id = $5 and company_id = $6`,
      [
        requiredString(body.title, "Title", 120),
        requiredString(body.category, "Category", 40),
        requiredString(body.summary, "Summary", 240),
        requiredString(body.body, "Body", 12000),
        id,
        manager.companyId,
      ],
    );
    return Response.json({ policy: await getPolicy(manager.companyId, id) });
  } catch (error) {
    return jsonError(error);
  }
}
