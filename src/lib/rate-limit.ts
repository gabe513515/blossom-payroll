import { sql } from "./db";

function trustedClientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const nearest = hops[hops.length - 1];
    if (nearest) return nearest;
  }
  return "local";
}

export function clientKey(request: Request, scope: string): string {
  return `${scope}:${trustedClientAddress(request)}`;
}

export function accountKey(scope: string, email: string): string {
  return `${scope}:account:${email.trim().toLowerCase()}`;
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const resetAt = new Date(now + windowMs).toISOString();
  const existing = await sql<{ count: number | string; reset_at: string }>(
    "select count, reset_at::text as reset_at from rate_limit_windows where key = $1",
    [key],
  );
  const row = existing[0];
  const expired = !row || new Date(row.reset_at).getTime() <= now;
  if (expired) {
    await sql(
      `insert into rate_limit_windows (key, count, reset_at) values ($1, 1, $2)
       on conflict (key) do update set count = 1, reset_at = excluded.reset_at`,
      [key, resetAt],
    );
    return true;
  }
  if (Number(row.count) >= limit) return false;
  await sql("update rate_limit_windows set count = count + 1 where key = $1", [key]);
  return true;
}
