import { requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { listDepartments } from "@/lib/queries";
import { getJobRole } from "@/lib/roles";
import { asRecord, HttpError, isUniqueViolation, jsonError, requiredId, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Role");
    const existing = await getJobRole(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Role was not found.");
    const body = asRecord(await request.json());
    const name = body.name == null ? existing.name : requiredString(body.name, "Role name", 80);
    const defaultPayRate =
      body.defaultPayRate == null ? existing.defaultPayRate : requiredNumber(body.defaultPayRate, "Default pay rate");
    if (defaultPayRate <= 0 || defaultPayRate > 500) {
      throw new HttpError(400, "Default pay rate must be between 0 and 500.");
    }
    const departments = await listDepartments(manager.companyId);
    let departmentId = existing.departmentId;
    if (body.departmentId !== undefined) {
      if (body.departmentId == null || body.departmentId === "") {
        departmentId = departments[0]?.id ?? null;
      } else {
        departmentId = requiredId(body.departmentId, "Department");
        if (!departments.some((department) => department.id === departmentId)) {
          throw new HttpError(400, "Department was not found.");
        }
      }
    }

    await sql(
      `update job_roles
       set name = $1, department_id = $2, default_pay_rate = $3
       where id = $4 and company_id = $5`,
      [name, departmentId, Math.round(defaultPayRate * 100) / 100, id, manager.companyId],
    );
    if (name !== existing.name) {
      await sql("update employees set role = $1, updated_at = now() where company_id = $2 and role_id = $3", [
        name,
        manager.companyId,
        id,
      ]);
    }
    return viewerJson({ role: await getJobRole(manager.companyId, id) });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "That role already exists for this company." }, { status: 409 });
    }
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Role");
    const existing = await getJobRole(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Role was not found.");
    const assigned = await sql<{ count: number | string }>(
      "select count(*) as count from employees where company_id = $1 and role_id = $2",
      [manager.companyId, id],
    );
    if (Number(assigned[0]?.count ?? 0) > 0) {
      throw new HttpError(400, "Reassign employees before removing this role.");
    }
    await sql("delete from job_roles where id = $1 and company_id = $2", [id, manager.companyId]);
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
