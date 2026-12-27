import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { grantedDirectoryRole, recordDirectoryGrant, requireManager } from "@/lib/access";
import { requireStepUp } from "@/lib/step-up";
import { sql } from "@/lib/db";
import { revokeSessionsForEmail } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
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
  isUniqueViolation,
  optionalNonNegativeMoney,
  optionalTaxYear,
  workerType,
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
    const flatWithholdingOverride =
      body.flatWithholdingOverride == null
        ? Boolean(existing.flatWithholdingOverride)
        : body.flatWithholdingOverride === true || body.flatWithholdingOverride === "true";
    const withholdingRate = flatWithholdingOverride
      ? body.withholdingRate == null
        ? existing.withholdingRate
        : requiredNumber(body.withholdingRate, "Withholding rate")
      : 0;
    if (withholdingRate < 0 || withholdingRate > 0.5) {
      throw new HttpError(400, "Withholding rate must be between 0 and 50%.");
    }
    const frequency = body.payFrequency == null ? existing.payFrequency : payFrequency(body.payFrequency);
    const grantedRole =
      body.appRole == null ? (existing.appRole === "manager" ? "manager" : "employee") : grantedDirectoryRole(body.appRole, manager.role);
    if (body.appRole != null && grantedRole !== (existing.appRole === "manager" ? "manager" : "employee")) {
      await requireStepUp(request);
    }
    const appRole = grantedRole === "manager" ? "manager" : "employee";
    const level = appRole === "manager" ? "manager" : body.accessLevel == null ? existing.accessLevel : accessLevel(body.accessLevel);
    const empWorkerType = body.workerType == null ? (existing.workerType ?? "w2") : workerType(body.workerType);
    const priorYtdYear = body.priorYtdYear === undefined ? (existing.priorYtdYear ?? null) : optionalTaxYear(body.priorYtdYear);
    const priorYtdGross = body.priorYtdGross === undefined ? (existing.priorYtdGross ?? 0) : optionalNonNegativeMoney(body.priorYtdGross, "Prior YTD gross wages");
    const priorYtdSsWages = body.priorYtdSsWages === undefined ? (existing.priorYtdSsWages ?? 0) : optionalNonNegativeMoney(body.priorYtdSsWages, "Prior YTD Social Security wages");
    const priorYtdFutaWages = body.priorYtdFutaWages === undefined ? (existing.priorYtdFutaWages ?? 0) : optionalNonNegativeMoney(body.priorYtdFutaWages, "Prior YTD FUTA wages");
    const priorYtdFedWithholding = body.priorYtdFedWithholding === undefined ? (existing.priorYtdFedWithholding ?? 0) : optionalNonNegativeMoney(body.priorYtdFedWithholding, "Prior YTD federal withholding");
    const priorYtdStateWithholding = body.priorYtdStateWithholding === undefined ? (existing.priorYtdStateWithholding ?? 0) : optionalNonNegativeMoney(body.priorYtdStateWithholding, "Prior YTD state withholding");

    await sql(
      `update employees
       set first_name = $1, last_name = $2, role = $3, role_id = $4, department_id = $5, pay_rate = $6,
           withholding_rate = $7, pay_frequency = $8, access_level = $9, app_role = $10, phone = $11, email = $12, hire_date = $13, status = $14, flat_withholding_override = $15,
           worker_type = $16, prior_ytd_year = $17, prior_ytd_gross = $18, prior_ytd_ss_wages = $19, prior_ytd_futa_wages = $20, prior_ytd_fed_withholding = $21, prior_ytd_state_withholding = $22,
           updated_at = now()
       where id = $23 and company_id = $24`,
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
        flatWithholdingOverride,
        empWorkerType,
        priorYtdYear,
        priorYtdGross,
        priorYtdSsWages,
        priorYtdFutaWages,
        priorYtdFedWithholding,
        priorYtdStateWithholding,
        id,
        manager.companyId,
      ],
    );
    await discardUnconfirmedPasswordAccounts(emailAddress(body.email));
    await recordDirectoryGrant(manager.companyId, emailAddress(body.email), grantedRole, manager.sub);
    if (employeeStatus(body.status) === "inactive" || employeeStatus(body.status) === "terminated") {
      await revokeSessionsForEmail(emailAddress(body.email));
    }
    // Setting status to Terminated from the edit form must apply the same offboarding steps as the Terminate action.
    if (employeeStatus(body.status) === "terminated" && existing.status !== "terminated") {
      const { businessToday } = await import("@/lib/dates");
      const { getCompanyProfile } = await import("@/lib/queries");
      const company = await getCompanyProfile(manager.companyId);
      const terminatedAt = businessToday(company.timezone);
      await sql(
        `update employees
         set terminated_at = coalesce(terminated_at, $1),
             termination_type = case when termination_type = '' then 'other' else termination_type end,
             include_in_final_pay = true,
             updated_at = now()
         where id = $2 and company_id = $3`,
        [terminatedAt, id, manager.companyId],
      );
      await sql("delete from shifts where employee_id = $1 and shift_date > $2", [id, terminatedAt]);
    }
    if (employeeStatus(body.status) === "active" && existing.status === "terminated") {
      const { businessToday } = await import("@/lib/dates");
      const { getCompanyProfile } = await import("@/lib/queries");
      const company = await getCompanyProfile(manager.companyId);
      await sql(
        `update employees
         set rehired_at = $1, terminated_at = null, termination_type = '', termination_reason = '',
             include_in_final_pay = false, updated_at = now()
         where id = $2 and company_id = $3`,
        [businessToday(company.timezone), id, manager.companyId],
      );
    }
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: existing.payRate !== payRate ? "pay_rate" : "employee",
      entityId: id,
      oldValues: { payRate: existing.payRate, status: existing.status, appRole: existing.appRole },
      newValues: { payRate, status: body.status, appRole },
    });
    return Response.json({ employee: await getEmployee(manager.companyId, id) });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "That email is already in the directory." }, { status: 409 });
    }
    return jsonError(error);
  }
}
