import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredId, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Worksite");
    const existing = await sql("select id from company_worksites where id = $1 and company_id = $2", [id, manager.companyId]);
    if (!existing[0]) throw new HttpError(404, "Worksite was not found.");
    const body = asRecord(await request.json());
    await sql(
      `update company_worksites
       set name = $1, address = $2, latitude = $3, longitude = $4, radius_meters = $5, timezone = $6, is_primary = $7, updated_at = now()
       where id = $8 and company_id = $9`,
      [
        requiredString(body.name, "Worksite name", 80),
        optionalString(body.address, "Address", 200),
        requiredNumber(body.latitude, "Latitude"),
        requiredNumber(body.longitude, "Longitude"),
        Math.round(requiredNumber(body.radiusMeters, "Perimeter radius")),
        optionalString(body.timezone, "Timezone", 60) || "America/Chicago",
        Boolean(body.isPrimary),
        id,
        manager.companyId,
      ],
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: "worksite",
      entityId: id,
      newValues: body,
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
