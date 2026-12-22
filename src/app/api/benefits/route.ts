import { accessDenied, requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { getEmployee } from "@/lib/queries";
import { sql } from "@/lib/db";
import { listBenefits, listEnrollments } from "@/lib/people";
import { listEmployees } from "@/lib/queries";
import { asRecord, HttpError, jsonError, requiredId, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const [benefits, enrollments, employees] = await Promise.all([
      listBenefits(viewer.companyId),
      listEnrollments(viewer.companyId),
      listEmployees(viewer.companyId),
    ]);
    if (runsPayroll(viewer.role)) return viewerJson({ benefits, enrollments, employees });
    return viewerJson({
      benefits,
      enrollments: enrollments.filter((row) => row.employeeId === viewer.employeeId),
      employees: employees.filter((employee) => employee.id === viewer.employeeId),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const employee = await getEmployee(viewer.companyId, employeeId);
    if (!employee) throw new HttpError(404, "Employee was not found.");
    const payroll = runsPayroll(viewer.role);
    if (!payroll && viewer.employeeId !== employeeId) {
      return accessDenied("You can change only your own 401(k) election.");
    }
    if (!payroll && body.benefitId != null) {
      return accessDenied("The company admin updates benefit enrollment.");
    }
    if (body.retirementRate != null) {
      const retirementRate = requiredNumber(body.retirementRate, "401(k) rate");
      if (retirementRate < 0 || retirementRate > 0.5) {
        throw new HttpError(400, "401(k) contribution must be between 0 and 50%.");
      }
      await sql("update employees set retirement_rate = $1, updated_at = now() where id = $2 and company_id = $3", [
        retirementRate,
        employeeId,
        viewer.companyId,
      ]);
      await sql(
        `update employee_benefits
         set status = $1
         where employee_id = $2
           and benefit_id = (select id from benefits where company_id = $3 and name = '401(k)')`,
        [retirementRate > 0 ? "enrolled" : "eligible", employeeId, viewer.companyId],
      );
    }
    if (body.benefitId != null) {
      const benefitId = requiredId(body.benefitId, "Benefit");
      const status = body.status;
      if (status !== "enrolled" && status !== "eligible" && status !== "waived") {
        throw new HttpError(400, "Benefit status is invalid.");
      }
      const benefit = await sql<{ id: number }>(
        "select id from benefits where id = $1 and company_id = $2",
        [benefitId, viewer.companyId],
      );
      if (!benefit[0]) throw new HttpError(404, "Benefit was not found.");
      await sql(
        `insert into employee_benefits (employee_id, benefit_id, status)
         values ($1, $2, $3)
         on conflict (employee_id, benefit_id) do update set status = excluded.status`,
        [employeeId, benefitId, status],
      );
    }
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
