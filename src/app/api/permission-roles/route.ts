import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { parsePermissions, PERMISSIONS } from "@/lib/permissions";
import { asRecord, HttpError, jsonError, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const roles = await sql<{ id: number; name: string; permissions: string }>(
      "select id, name, permissions from company_permission_roles where company_id = $1 order by name",
      [manager.companyId],
    );
    return viewerJson({
      permissions: PERMISSIONS,
      roles: roles.map((role) => ({ id: role.id, name: role.name, permissions: parsePermissions(role.permissions) })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const name = requiredString(body.name, "Role name", 80);
    const permissions = Array.isArray(body.permissions) ? body.permissions.filter((item) => typeof item === "string") : [];
    const inserted = await sql<{ id: number }>(
      `insert into company_permission_roles (company_id, name, permissions) values ($1, $2, $3) returning id`,
      [manager.companyId, name, JSON.stringify(permissions)],
    );
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "create",
      entityType: "permission_role",
      entityId: inserted[0].id,
      newValues: { name, permissions },
    });
    return viewerJson({ id: inserted[0].id }, 201);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "That permission role already exists." }, { status: 409 });
    }
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const employeeId = Number(body.employeeId);
    const roleId = body.permissionRoleId == null || body.permissionRoleId === "" ? null : Number(body.permissionRoleId);
    if (!Number.isInteger(employeeId) || employeeId <= 0) throw new HttpError(400, "Employee is invalid.");
    await sql("update employees set permission_role_id = $1, updated_at = now() where id = $2 and company_id = $3", [
      roleId,
      employeeId,
      manager.companyId,
    ]);
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "assign",
      entityType: "permission_role",
      entityId: employeeId,
      newValues: { permissionRoleId: roleId },
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
