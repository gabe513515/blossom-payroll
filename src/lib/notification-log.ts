import { sql } from "./db";

/**
 * Durable "already sent" log for scheduled emails (payment recovery, abandoned signup,
 * win-back, pre-payday, EFTPS). A row is claimed before sending so two overlapping cron
 * runs can never send the same email twice. If the send fails, the claim is released so
 * the next run can retry.
 */
export async function claimNotification(
  companyId: number,
  kind: string,
  stepKey: string,
  recipient = "",
): Promise<boolean> {
  const rows = await sql<{ id: number }>(
    `insert into notification_send_log (company_id, kind, step_key, recipient)
     values ($1, $2, $3, $4)
     on conflict (company_id, kind, step_key) do nothing
     returning id`,
    [companyId, kind, stepKey, recipient],
  );
  return rows.length > 0;
}

export async function releaseNotification(companyId: number, kind: string, stepKey: string): Promise<void> {
  await sql("delete from notification_send_log where company_id = $1 and kind = $2 and step_key = $3", [
    companyId,
    kind,
    stepKey,
  ]);
}

export async function markNotifications(
  companyId: number,
  kind: string,
  stepKeys: string[],
  recipient = "",
): Promise<void> {
  for (const stepKey of stepKeys) {
    await sql(
      `insert into notification_send_log (company_id, kind, step_key, recipient)
       values ($1, $2, $3, $4)
       on conflict (company_id, kind, step_key) do nothing`,
      [companyId, kind, stepKey, recipient],
    );
  }
}

export async function sentStepKeys(companyId: number, kind: string): Promise<Set<string>> {
  const rows = await sql<{ step_key: string }>(
    "select step_key from notification_send_log where company_id = $1 and kind = $2",
    [companyId, kind],
  );
  return new Set(rows.map((row) => row.step_key));
}
