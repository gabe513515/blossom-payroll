import { sql } from "./db";
import { trustedClientAddress } from "./rate-limit";

export async function writeSecurityEvent(input: {
  kind: string;
  actorEmail?: string;
  request?: Request;
  detail?: unknown;
}): Promise<void> {
  try {
    await sql(
      `insert into security_events (kind, actor_email, ip, detail) values ($1, $2, $3, $4)`,
      [
        input.kind,
        (input.actorEmail ?? "").trim().toLowerCase(),
        input.request ? trustedClientAddress(input.request) : "",
        JSON.stringify(input.detail ?? {}),
      ],
    );
  } catch {
    // Security event logging must never break the request path.
  }
}

export async function failedLoginSpike(ip: string, windowMinutes = 15, threshold = 20): Promise<boolean> {
  const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
  const rows = await sql<{ n: number | string }>(
    `select count(*) as n from security_events where kind = 'failed_login' and ip = $1 and created_at >= $2`,
    [ip, since],
  ).catch(() => [{ n: 0 }]);
  return Number(rows[0]?.n ?? 0) >= threshold;
}
