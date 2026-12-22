import { requireCompany, requireManager, runsPayroll, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { listDepartments } from "@/lib/queries";
import { getJobRole, listJobRoles } from "@/lib/roles";
import { asRecord, HttpError, isUniqueViolation, jsonError, requiredId, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const roles = await listJobRoles(viewer.companyId);
    if (runsPayroll(viewer.role) || viewer.role === "manager") return viewerJson({ roles });
    return viewerJson({
      roles: roles.map((role) => ({ ...role, defaultPayRate: 0 })),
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
    const defaultPayRate = body.defaultPayRate == null ? 16 : requiredNumber(body.defaultPayRate, "Default pay rate");
    if (defaultPayRate <= 0 || defaultPayRate > 500) {
      throw new HttpError(400, "Default pay rate must be between 0 and 500.");
    }
    const departments = await listDepartments(manager.companyId);
    let departmentId: number | null = departments[0]?.id ?? null;
    if (body.departmentId != null && body.departmentId !== "") {
      departmentId = requiredId(body.departmentId, "Department");
      if (!departments.some((department) => department.id === departmentId)) {
        throw new HttpError(400, "Department was not found.");
      }
    }
    const inserted = await sql<{ id: number }>(
      `insert into job_roles (company_id, name, department_id, default_pay_rate)
       values ($1, $2, $3, $4)
       returning id`,
      [manager.companyId, name, departmentId, Math.round(defaultPayRate * 100) / 100],
    );
    return viewerJson({ role: await getJobRole(manager.companyId, inserted[0].id) }, 201);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "That role already exists for this company." }, { status: 409 });
    }
    return jsonError(error);
  }
}
