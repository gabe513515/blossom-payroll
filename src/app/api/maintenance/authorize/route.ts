import { requireApprover, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ACTIONS = {
  authorize: { status: "approved", authorization: "authorized" },
  unauthorize: { status: "pending", authorization: "pending" },
  reject: { status: "flagged", authorization: "rejected" },
  lock: { status: "approved", authorization: "locked" },
} as const;

export async function POST(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const action = body.action;
    if (action !== "authorize" && action !== "unauthorize" && action !== "reject" && action !== "lock") {
      throw new HttpError(400, "Action must be authorize, unauthorize, reject, or lock.");
    }
    const ids = Array.isArray(body.timesheetIds) ? body.timesheetIds.map((value) => requiredId(value, "Timesheet")) : [];
    if (ids.length === 0) throw new HttpError(400, "Select at least one timesheet.");
    const next = ACTIONS[action];
    for (const id of ids) {
      const rows = await sql<{ id: number; employee_id: number; authorization_status: string }>(
        `select t.id, t.employee_id, coalesce(t.authorization_status, 'pending') as authorization_status
         from timesheets t
         join employees e on e.id = t.employee_id
         where t.id = $1 and e.company_id = $2`,
        [id, viewer.companyId],
      );
      const row = rows[0];
      if (!row) throw new HttpError(404, "Timesheet was not found.");
      if (viewer.employeeId != null && viewer.employeeId === Number(row.employee_id) && action !== "unauthorize") {
        throw new HttpError(403, "You cannot authorize your own timesheet.");
      }
      if (row.authorization_status === "locked" && action !== "unauthorize") {
        throw new HttpError(400, "Unlock this timesheet before changing it.");
      }
      await sql(
        `update timesheets
         set status = $1, authorization_status = $2, updated_at = now()
         where id = $3`,
        [next.status, next.authorization, id],
      );
      await writeAudit({
        companyId: viewer.companyId,
        actorSub: viewer.sub,
        actorEmail: viewer.email,
        action: `timesheet_${action}`,
        entityType: "timesheet",
        entityId: id,
        oldValues: { authorizationStatus: row.authorization_status },
        newValues: {
          authorizationStatus: next.authorization,
          status: next.status,
          ...(viewer.proxy
            ? { viaProxy: true, actingAs: viewer.proxy.targetName, actingAsEmployeeId: viewer.proxy.targetEmployeeId }
            : {}),
        },
      });
    }
    return viewerJson({ ok: true, updated: ids.length });
  } catch (error) {
    return jsonError(error);
  }
}
