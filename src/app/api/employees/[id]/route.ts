import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { getEmployee, listDepartments } from "@/lib/queries";
import { resolveAssignedRole } from "@/lib/roles";
import {
  accessLevel,
  asRecord,
  emailAddress,
  employeeStatus,
  HttpError,
  jsonError,
  requiredDate,
  requiredId,
  payFrequency,
  requiredNumber,
  requiredString,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Employee");
    const existing = await getEmployee(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Employee was not found.");
    const body = asRecord(await request.json());
    const assignedRole = await resolveAssignedRole(
      manager.companyId,
      body.roleId ?? existing.roleId,
      body.role ?? existing.role,
    );
    const departmentId = requiredId(body.departmentId, "Department");
    const departments = await listDepartments(manager.companyId);
    if (!departments.some((department) => department.id === departmentId)) {
      throw new HttpError(400, "Department was not found.");
    }
    const payRate = requiredNumber(body.payRate, "Pay rate");
    if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
    const withholdingRate =
      body.withholdingRate == null ? existing.withholdingRate : requiredNumber(body.withholdingRate, "Withholding rate");
    if (withholdingRate < 0 || withholdingRate > 0.5) {
      throw new HttpError(400, "Withholding rate must be between 0 and 50%.");
    }
    const frequency = body.payFrequency == null ? existing.payFrequency : payFrequency(body.payFrequency);
    const level = body.accessLevel == null ? existing.accessLevel : accessLevel(body.accessLevel);
    const appRole = body.appRole == null ? existing.appRole : body.appRole === "manager" ? "manager" : "employee";

    await sql(
      `update employees
       set first_name = $1, last_name = $2, role = $3, role_id = $4, department_id = $5, pay_rate = $6,
           withholding_rate = $7, pay_frequency = $8, access_level = $9, app_role = $10, phone = $11, email = $12, hire_date = $13, status = $14, updated_at = now()
       where id = $15 and company_id = $16`,
      [
        requiredString(body.firstName, "First name", 60),
        requiredString(body.lastName, "Last name", 60),
        assignedRole.name,
        assignedRole.id,
        departmentId,
        payRate,
        withholdingRate,
        frequency,
        level,
        appRole,
        requiredString(body.phone, "Phone", 40),
        emailAddress(body.email),
        requiredDate(body.hireDate, "Hire date"),
        employeeStatus(body.status),
        id,
        manager.companyId,
      ],
    );
    await discardUnconfirmedPasswordAccounts(emailAddress(body.email));
    return Response.json({ employee: await getEmployee(manager.companyId, id) });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "That email is already in the directory." }, { status: 409 });
    }
    return jsonError(error);
  }
}
