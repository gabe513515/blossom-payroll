import { requireApprover, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { appendPunchEditAudit, requireEditReason } from "@/lib/compliance";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredDate, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const workDate = requiredDate(body.workDate, "Work date");
    const employee = await sql<{ id: number }>("select id from employees where id = $1 and company_id = $2", [
      employeeId,
      viewer.companyId,
    ]);
    if (!employee[0]) throw new HttpError(404, "Employee was not found.");
    const absent = body.absent === true || body.absent === "true";
    const comment = optionalString(body.comment, "Comment", 500);
    const editReason = absent ? requireEditReason(body.editReason ?? body.comment) : "";
    const existing = await sql<{ id: number }>(
      "select id from timesheet_day_flags where company_id = $1 and employee_id = $2 and work_date = $3",
      [viewer.companyId, employeeId, workDate],
    );
    if (existing[0]) {
      await sql(
        `update timesheet_day_flags
         set absent = $1, comment = $2, updated_by_sub = $3, updated_by_email = $4, updated_at = now()
         where id = $5`,
        [absent, comment, viewer.sub, viewer.email, existing[0].id],
      );
    } else {
      await sql(
        `insert into timesheet_day_flags (company_id, employee_id, work_date, absent, comment, updated_by_sub, updated_by_email)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [viewer.companyId, employeeId, workDate, absent, comment, viewer.sub, viewer.email],
      );
    }
    if (absent) {
      await appendPunchEditAudit({
        viewer,
        employeeId,
        timesheetId: null,
        action: "absent",
        originalValue: { workDate, absent: false },
        newValue: { workDate, absent: true, comment },
        editReason,
      });
    } else {
      await writeAudit({
        companyId: viewer.companyId,
        actorSub: viewer.sub,
        actorEmail: viewer.email,
        action: "timesheet_comment",
        entityType: "employee",
        entityId: employeeId,
        newValues: {
          workDate,
          absent,
          comment,
          ...(viewer.proxy
            ? { viaProxy: true, actingAs: viewer.proxy.targetName, actingAsEmployeeId: viewer.proxy.targetEmployeeId }
            : {}),
        },
      });
    }
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
