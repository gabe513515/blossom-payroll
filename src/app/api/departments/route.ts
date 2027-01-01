import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { listDepartments } from "@/lib/queries";
import { asRecord, HttpError, isUniqueViolation, jsonError, optionalString, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson({ departments: await listDepartments(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const name = requiredString(body.name, "Department name", 80);
    const color = optionalString(body.color, "Color", 24) || "#2563eb";
    const costCenterCode = optionalString(body.costCenterCode, "Cost center code", 40);
    const description = optionalString(body.description, "Description", 200);
    const maxOrder = (
      await sql<{ max_order: number | null }>(
        "select max(sort_order) as max_order from departments where company_id = $1",
        [manager.companyId],
      )
    )[0]?.max_order ?? 0;

    try {
      const inserted = await sql<{ id: number }>(
        `insert into departments (company_id, name, color, sort_order, cost_center_code, description)
         values ($1, $2, $3, $4, $5, $6)
         returning id`,
        [manager.companyId, name, color, Number(maxOrder) + 1, costCenterCode, description],
      );
      await writeAudit({
        companyId: manager.companyId,
        actorSub: manager.sub,
        actorEmail: manager.email,
        action: "create",
        entityType: "department",
        entityId: inserted[0].id,
        newValues: { name, color, costCenterCode, description },
      });
      return viewerJson({ id: inserted[0].id, departments: await listDepartments(manager.companyId) }, 201);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HttpError(409, "A department with that name already exists.");
      }
      throw err;
    }
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const id = requiredId(body.id, "Department");
    const existing = (
      await sql<{ id: number; name: string; color: string; cost_center_code: string; description: string }>(
        "select id, name, color, cost_center_code, description from departments where id = $1 and company_id = $2",
        [id, manager.companyId],
      )
    )[0];
    if (!existing) throw new HttpError(404, "Department was not found.");
    const name = body.name == null ? existing.name : requiredString(body.name, "Department name", 80);
    const color = body.color == null ? existing.color : optionalString(body.color, "Color", 24) || existing.color;
    const costCenterCode =
      body.costCenterCode == null ? existing.cost_center_code : optionalString(body.costCenterCode, "Cost center code", 40);
    const description =
      body.description == null ? existing.description : optionalString(body.description, "Description", 200);

    await sql(
      `update departments
       set name = $1, color = $2, cost_center_code = $3, description = $4
       where id = $5 and company_id = $6`,
      [name, color, costCenterCode, description, id, manager.companyId],
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: "department",
      entityId: id,
      newValues: { name, color, costCenterCode, description },
    });
    return viewerJson({ ok: true, departments: await listDepartments(manager.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
