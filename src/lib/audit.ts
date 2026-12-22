import { sql } from "./db";

export async function writeAudit(input: {
  companyId?: number | null;
  actorSub: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  oldValues?: unknown;
  newValues?: unknown;
}): Promise<void> {
  await sql(
    `insert into audit_log (company_id, actor_sub, actor_email, action, entity_type, entity_id, old_values, new_values)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.companyId ?? null,
      input.actorSub,
      input.actorEmail,
      input.action,
      input.entityType,
      input.entityId == null ? "" : String(input.entityId),
      JSON.stringify(input.oldValues ?? {}),
      JSON.stringify(input.newValues ?? {}),
    ],
  );
}

export async function listAudit(companyId: number, limit = 200) {
  return sql<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    old_values: string;
    new_values: string;
    created_at: string;
  }>(
    `select id, actor_email, action, entity_type, entity_id, old_values, new_values, created_at::text as created_at
     from audit_log
     where company_id = $1
     order by id desc
     limit $2`,
    [companyId, limit],
  );
}
