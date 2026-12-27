import { sql } from "./db";
import { HttpError } from "./validate";

const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;

export async function assertLoginAllowed(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  const rows = await sql<{ failures: number | string; locked_until: string | null }>(
    "select failures, locked_until::text as locked_until from login_lockouts where email = $1",
    [normalized],
  ).catch(() => []);
  const row = rows[0];
  if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    throw new HttpError(429, "This account is temporarily locked after too many failed sign-in attempts.");
  }
}

export async function recordLoginFailure(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  const lockedUntil = new Date(Date.now() + LOCK_MS).toISOString();
  await sql(
    `insert into login_lockouts (email, failures, locked_until, updated_at)
     values ($1, 1, null, $2)
     on conflict (email) do update set
       failures = login_lockouts.failures + 1,
       locked_until = case when login_lockouts.failures + 1 >= $3 then $4 else login_lockouts.locked_until end,
       updated_at = excluded.updated_at`,
    [normalized, new Date().toISOString(), MAX_FAILURES, lockedUntil],
  ).catch(() => undefined);
}

export async function clearLoginFailures(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  await sql("delete from login_lockouts where email = $1", [normalized]).catch(() => undefined);
}
