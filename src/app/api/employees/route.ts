import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import {
  grantedDirectoryRole,
  hideEmployeePay,
  recordDirectoryGrant,
  requireCompany,
  requireManager,
  runsPayroll,
  viewerJson,
} from "@/lib/access";
import { assertBillingAllowsStaff } from "@/lib/billing-guard";
import { sql } from "@/lib/db";
import { createOfferForExistingEmployee, statusesForCompany } from "@/lib/offers";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, getEmployee, listDepartments, listEmployees } from "@/lib/queries";
import { listJobRoles, resolveAssignedRole } from "@/lib/roles";
import {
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
    await assertBillingAllowsStaff(manager.companyId);
    const body = asRecord(await request.json());
    const assignedRole = await resolveAssignedRole(manager.companyId, body.roleId, body.role);
    const departmentId = requiredId(body.departmentId ?? assignedRole.departmentId, "Department");
    const departments = await listDepartments(manager.companyId);
    if (!departments.some((department) => department.id === departmentId)) {
      throw new HttpError(400, "Department was not found.");
    }
    const payRate = requiredNumber(body.payRate, "Pay rate");
    if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
    const flatWithholdingOverride = body.flatWithholdingOverride === true || body.flatWithholdingOverride === "true";
    const withholdingRate = flatWithholdingOverride
      ? body.withholdingRate == null
        ? 0.18
        : requiredNumber(body.withholdingRate, "Withholding rate")
      : 0;
    if (withholdingRate < 0 || withholdingRate > 0.5) {
      throw new HttpError(400, "Withholding rate must be between 0 and 50%.");
    }
    const company = await getCompanyProfile(manager.companyId);
    const frequency = body.payFrequency == null ? asPayFrequency(company.pay_schedule) : payFrequency(body.payFrequency);
    const grantedRole = grantedDirectoryRole(body.appRole, manager.role);
    const appRole = grantedRole === "manager" ? "manager" : "employee";
    const level = appRole === "manager" ? "manager" : "staff";
    const email = directoryEmail(body.email);
    const sendOfferEmail = shouldSendOfferEmail(body.sendOfferEmail, email);
    const empWorkerType = workerType(body.workerType);
    const priorYtdYear = optionalTaxYear(body.priorYtdYear);
    const priorYtdGross = optionalNonNegativeMoney(body.priorYtdGross, "Prior YTD gross wages");
    const priorYtdSsWages = optionalNonNegativeMoney(body.priorYtdSsWages, "Prior YTD Social Security wages");
    const priorYtdFutaWages = optionalNonNegativeMoney(body.priorYtdFutaWages, "Prior YTD FUTA wages");
    const priorYtdFedWithholding = optionalNonNegativeMoney(body.priorYtdFedWithholding, "Prior YTD federal withholding");
    const priorYtdStateWithholding = optionalNonNegativeMoney(body.priorYtdStateWithholding, "Prior YTD state withholding");

    const inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, role_id, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, flat_withholding_override, worker_type, prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages, prior_ytd_futa_wages, prior_ytd_fed_withholding, prior_ytd_state_withholding)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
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
        email,
        requiredDate(body.hireDate, "Hire date"),
        employeeStatus(body.status ?? "active"),
        flatWithholdingOverride,
        empWorkerType,
        priorYtdYear,
        priorYtdGross,
        priorYtdSsWages,
        priorYtdFutaWages,
        priorYtdFedWithholding,
        priorYtdStateWithholding,
      ],
    );
    const { enqueueNewHireReport } = await import("@/lib/new-hire");
    await enqueueNewHireReport({
      companyId: manager.companyId,
      employeeId: inserted[0].id,
      hireDate: requiredDate(body.hireDate, "Hire date"),
      state: (typeof body.taxState === "string" && body.taxState.trim()) || company.tax_state || "",
    }).catch(() => undefined);
    await discardUnconfirmedPasswordAccounts(email);
    await recordDirectoryGrant(manager.companyId, email, grantedRole, manager.sub);
    const employee = await getEmployee(manager.companyId, inserted[0].id);
    if (!employee) throw new HttpError(500, "Could not save the employee.");

    if (!sendOfferEmail) {
      return Response.json({ employee, offer: null, email: null }, { status: 201 });
    }

    try {
      const result = await createOfferForExistingEmployee(manager.companyId, manager.companyName, manager.sub, {
        id: employee.id,
        firstName: employee.firstName,
        lastName: employee.lastName,
        email: employee.email,
        role: employee.role,
        roleId: employee.roleId,
        departmentId: employee.departmentId,
        payRate: employee.payRate,
        payFrequency: employee.payFrequency,
        hireDate: employee.hireDate,
        phone: employee.phone,
      });
      const statuses = await statusesForCompany(manager.companyId);
      const status = statuses.get(employee.id);
      return Response.json(
        {
          employee: {
            ...employee,
            onboardingStatus: status?.onboardingStatus ?? "offer_sent",
            i9Status: status?.i9Status ?? "not_started",
            offerId: status?.offerId ?? result.offer.id,
          },
          offer: result.offer,
          email: result.email,
        },
        { status: 201 },
      );
    } catch (offerError) {
      const message = offerError instanceof Error ? offerError.message : "Could not send the offer letter.";
      return Response.json(
        {
          employee,
          offer: null,
          email: null,
          offerError: message,
        },
        { status: 201 },
      );
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "That email is already in the directory." }, { status: 409 });
    }
    return jsonError(error);
  }
}

function directoryEmail(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new HttpError(400, "Email must be text.");
  if (value.trim() === "") return "";
  return emailAddress(value);
}

function shouldSendOfferEmail(value: unknown, email: string): boolean {
  if (!email) return false;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  return true;
}
