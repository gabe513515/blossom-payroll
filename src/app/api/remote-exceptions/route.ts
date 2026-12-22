import { requireApprover, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredDate, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const workDate = requiredDate(body.workDate, "Work date");
    const employee = await sql("select id from employees where id = $1 and company_id = $2", [employeeId, manager.companyId]);
    if (!employee[0]) throw new HttpError(404, "Employee was not found.");
    await sql(
      `insert into remote_work_exceptions (company_id, employee_id, work_date, reason, approved_by)
       values ($1, $2, $3, $4, $5)
       on conflict (employee_id, work_date) do update set reason = excluded.reason, approved_by = excluded.approved_by`,
      [manager.companyId, employeeId, workDate, optionalString(body.reason, "Reason", 300), manager.sub],
    );
    return viewerJson({ ok: true }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
