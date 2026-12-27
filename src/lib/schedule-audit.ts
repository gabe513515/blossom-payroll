import type { CompanyViewer } from "./access";
import { sql } from "./db";

export type ScheduleAuditAction =
  | "create"
  | "edit"
  | "reassign"
  | "float"
  | "cancel"
  | "rotation"
  | "auto_assign"
  | "absence"
  | "claim"
  | "post";

export type ScheduleAuditEvent = {
  id: number;
  actorName: string;
  actorEmail: string;
  viaProxy: boolean;
  actingAsEmployeeId: number | null;
  action: string;
  shiftId: number | null;
  employeeId: number | null;
  reason: string;
  beforeValues: string;
  afterValues: string;
  createdAt: string;
};

export async function writeScheduleAudit(input: {
  viewer: Pick<CompanyViewer, "companyId" | "sub" | "email" | "name" | "proxy">;
  action: ScheduleAuditAction;
  shiftId?: number | null;
  employeeId?: number | null;
  reason?: string;
  before?: unknown;
  after?: unknown;
}) {
  await sql(
    `insert into schedule_audit_events (
       company_id, actor_sub, actor_email, actor_name, via_proxy, acting_as_employee_id,
       action, shift_id, employee_id, reason, before_values, after_values
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      input.viewer.companyId,
      input.viewer.sub,
      input.viewer.email,
      input.viewer.proxy?.actorName || input.viewer.name || "System",
      Boolean(input.viewer.proxy),
      input.viewer.proxy?.targetEmployeeId ?? null,
      input.action,
      input.shiftId ?? null,
      input.employeeId ?? null,
      input.reason ?? "",
      JSON.stringify(input.before ?? {}),
      JSON.stringify(input.after ?? {}),
    ],
  );
}

export async function listScheduleAudit(companyId: number, limit = 80): Promise<ScheduleAuditEvent[]> {
  const rows = await sql<{
    id: number;
    actor_name: string;
    actor_email: string;
    via_proxy: boolean | number;
    acting_as_employee_id: number | null;
    action: string;
    shift_id: number | null;
    employee_id: number | null;
    reason: string;
    before_values: string;
    after_values: string;
    created_at: string;
  }>(
    `select id, actor_name, actor_email, via_proxy, acting_as_employee_id, action, shift_id, employee_id,
            reason, before_values, after_values, created_at::text as created_at
     from schedule_audit_events
     where company_id = $1
     order by id desc
     limit $2`,
    [companyId, limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    viaProxy: row.via_proxy === true || row.via_proxy === 1,
    actingAsEmployeeId: row.acting_as_employee_id == null ? null : Number(row.acting_as_employee_id),
    action: row.action,
    shiftId: row.shift_id == null ? null : Number(row.shift_id),
    employeeId: row.employee_id == null ? null : Number(row.employee_id),
    reason: row.reason,
    beforeValues: row.before_values,
    afterValues: row.after_values,
    createdAt: String(row.created_at),
  }));
}
