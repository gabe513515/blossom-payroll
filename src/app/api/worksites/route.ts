import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredId, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const worksites = await sql(
      `select id, name, address, latitude, longitude, radius_meters as "radiusMeters", timezone,
              is_primary as "isPrimary", location_code as "locationCode", state_code as "stateCode",
              minimum_wage as "minimumWage"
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
    const latitude = body.latitude == null || body.latitude === "" ? 0 : requiredNumber(body.latitude, "Latitude");
    const longitude = body.longitude == null || body.longitude === "" ? 0 : requiredNumber(body.longitude, "Longitude");
    const radius = body.radiusMeters == null || body.radiusMeters === "" ? 150 : requiredNumber(body.radiusMeters, "Perimeter radius");
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new HttpError(400, "Worksite coordinates are invalid.");
    }
    if (radius < 25 || radius > 5000) throw new HttpError(400, "Perimeter radius must be between 25 and 5000 meters.");
    const locationCode = optionalString(body.locationCode, "Location code", 40);
    const stateCode = optionalString(body.stateCode, "State", 2).toUpperCase();
    const minimumWage =
      body.minimumWage == null || body.minimumWage === ""
        ? null
        : requiredNumber(body.minimumWage, "Minimum wage");
    if (minimumWage != null && (minimumWage < 7.25 || minimumWage > 100)) {
      throw new HttpError(400, "Location minimum wage must be between $7.25 and $100.00.");
    }
    const inserted = await sql<{ id: number }>(
      `insert into company_worksites (company_id, name, address, latitude, longitude, radius_meters, timezone, is_primary, location_code, state_code, minimum_wage)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        manager.companyId,
        requiredString(body.name, "Worksite name", 80),
        optionalString(body.address, "Address", 200),
        latitude,
        longitude,
        Math.round(radius),
        optionalString(body.timezone, "Timezone", 60) || "America/Chicago",
        Boolean(body.isPrimary),
        locationCode,
        stateCode,
        minimumWage,
      ],
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "create",
      entityType: "worksite",
      entityId: inserted[0].id,
      newValues: { ...body, locationCode, stateCode, minimumWage },
    });
    return viewerJson({ id: inserted[0].id }, 201);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const id = requiredId(body.id, "Worksite");
    const existing = (
      await sql<{
        id: number;
        name: string;
        address: string;
        location_code: string;
        state_code: string;
        minimum_wage: number | null;
      }>(
        "select id, name, address, location_code, state_code, minimum_wage from company_worksites where id = $1 and company_id = $2",
        [id, manager.companyId],
      )
    )[0];
    if (!existing) throw new HttpError(404, "Worksite was not found.");
    const name = body.name == null ? existing.name : requiredString(body.name, "Worksite name", 80);
    const address = body.address == null ? existing.address : optionalString(body.address, "Address", 200);
    const locationCode = body.locationCode == null ? existing.location_code : optionalString(body.locationCode, "Location code", 40);
    const stateCode = body.stateCode == null ? existing.state_code : optionalString(body.stateCode, "State", 2).toUpperCase();
    const minimumWage =
      body.minimumWage === undefined
        ? existing.minimum_wage
        : body.minimumWage == null || body.minimumWage === ""
          ? null
          : requiredNumber(body.minimumWage, "Minimum wage");
    if (minimumWage != null && (minimumWage < 7.25 || minimumWage > 100)) {
      throw new HttpError(400, "Location minimum wage must be between $7.25 and $100.00.");
    }
    await sql(
      `update company_worksites
       set name = $1, address = $2, location_code = $3, state_code = $4, minimum_wage = $5, updated_at = now()
       where id = $6 and company_id = $7`,
      [name, address, locationCode, stateCode, minimumWage, id, manager.companyId],
    );
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
