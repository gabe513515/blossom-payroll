import { requireHiring } from "@/lib/access";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

const STAGES = new Set(["applied", "interview", "offer", "declined"]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Candidate");
    const body = asRecord(await request.json());
    const existing = await sql<{ stage: string }>(
      `select c.stage
       from candidates c
       join job_openings o on o.id = c.opening_id
       where c.id = $1 and o.company_id = $2`,
      [id, manager.companyId],
    );
    if (!existing[0]) throw new HttpError(404, "Candidate was not found.");
    if (existing[0].stage === "hired") throw new HttpError(400, "A hired candidate cannot be moved.");
    const stage = typeof body.stage === "string" ? body.stage : existing[0].stage;
    if (!STAGES.has(stage)) throw new HttpError(400, "Candidate stage is invalid.");
    const notes = body.notes == null ? null : optionalString(body.notes, "Notes", 400);
    await sql(
      `update candidates
       set stage = $1, notes = coalesce($2, notes)
       where id = $3`,
      [stage, notes, id],
    );
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
