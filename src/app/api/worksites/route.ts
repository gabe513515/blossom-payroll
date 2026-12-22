import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const worksites = await sql(
      `select id, name, address, latitude, longitude, radius_meters as "radiusMeters", timezone, is_primary as "isPrimary"
       from company_worksites where company_id = $1 order by is_primary desc, name`,
      [viewer.companyId],
    );
    return viewerJson({ worksites });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const latitude = requiredNumber(body.latitude, "Latitude");
    const longitude = requiredNumber(body.longitude, "Longitude");
    const radius = body.radiusMeters == null ? 150 : requiredNumber(body.radiusMeters, "Perimeter radius");
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new HttpError(400, "Worksite coordinates are invalid.");
    }
    if (radius < 25 || radius > 5000) throw new HttpError(400, "Perimeter radius must be between 25 and 5000 meters.");
    const inserted = await sql<{ id: number }>(
      `insert into company_worksites (company_id, name, address, latitude, longitude, radius_meters, timezone, is_primary)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        manager.companyId,
        requiredString(body.name, "Worksite name", 80),
        optionalString(body.address, "Address", 200),
        latitude,
        longitude,
        Math.round(radius),
        optionalString(body.timezone, "Timezone", 60) || "America/Chicago",
        Boolean(body.isPrimary),
      ],
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "create",
      entityType: "worksite",
      entityId: inserted[0].id,
      newValues: body,
    });
    return viewerJson({ id: inserted[0].id }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
