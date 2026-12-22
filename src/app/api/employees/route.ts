import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { hideEmployeePay, requireCompany, requireManager, runsPayroll, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { statusesForCompany } from "@/lib/offers";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, getEmployee, listDepartments, listEmployees } from "@/lib/queries";
import { listJobRoles, resolveAssignedRole } from "@/lib/roles";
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

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const [employees, departments, roles, statuses, company] = await Promise.all([
      listEmployees(viewer.companyId),
      listDepartments(viewer.companyId),
      listJobRoles(viewer.companyId),
      statusesForCompany(viewer.companyId),
      getCompanyProfile(viewer.companyId),
    ]);
    const paySchedule = asPayFrequency(company.pay_schedule);
    const withStatus = employees.map((employee) => {
      const status = statuses.get(employee.id);
      return {
        ...employee,
        onboardingStatus: status?.onboardingStatus ?? "verified",
        i9Status: status?.i9Status ?? "not_started",
        offerId: status?.offerId ?? null,
      };
    });
    if (runsPayroll(viewer.role)) return viewerJson({ employees: withStatus, departments, roles, paySchedule });
    if (viewer.role === "manager") {
      return viewerJson({
        employees: withStatus.map(hideEmployeePay),
        departments,
        roles: roles.map((role) => ({ ...role, defaultPayRate: 0 })),
        paySchedule,
      });
    }
    return viewerJson({
      employees: withStatus.filter((employee) => employee.id === viewer.employeeId),
      departments,
      roles: roles.map((role) => ({ ...role, defaultPayRate: 0 })),
      paySchedule,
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
    const assignedRole = await resolveAssignedRole(manager.companyId, body.roleId, body.role);
    const departmentId = requiredId(body.departmentId ?? assignedRole.departmentId, "Department");
    const departments = await listDepartments(manager.companyId);
    if (!departments.some((department) => department.id === departmentId)) {
      throw new HttpError(400, "Department was not found.");
    }
    const payRate = requiredNumber(body.payRate, "Pay rate");
    if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
    const withholdingRate = body.withholdingRate == null ? 0.18 : requiredNumber(body.withholdingRate, "Withholding rate");
    if (withholdingRate < 0 || withholdingRate > 0.5) {
      throw new HttpError(400, "Withholding rate must be between 0 and 50%.");
    }
    const company = await getCompanyProfile(manager.companyId);
    const frequency = body.payFrequency == null ? asPayFrequency(company.pay_schedule) : payFrequency(body.payFrequency);
    const level = body.accessLevel == null ? "staff" : accessLevel(body.accessLevel);
    const appRole = body.appRole === "manager" ? "manager" : "employee";

    const inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, role_id, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       returning id`,
      [
        manager.companyId,
        requiredString(body.firstName, "First name", 60),
        requiredString(body.lastName, "Last name", 60),
        assignedRole.name,
        assignedRole.id,
        departmentId,
        payRate,
        withholdingRate,
        0,
        frequency,
        level,
        appRole,
        requiredString(body.phone, "Phone", 40),
        emailAddress(body.email),
        requiredDate(body.hireDate, "Hire date"),
        employeeStatus(body.status ?? "active"),
      ],
    );
    await discardUnconfirmedPasswordAccounts(emailAddress(body.email));
    const employee = await getEmployee(manager.companyId, inserted[0].id);
    return Response.json({ employee }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "That email is already in the directory." }, { status: 409 });
    }
    return jsonError(error);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}
