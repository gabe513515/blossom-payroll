import { sql } from "./db";

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

function looksLikeIp(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (IPV4.test(trimmed)) {
    return trimmed.split(".").every((part) => {
      const n = Number(part);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  return trimmed.includes(":") && IPV6.test(trimmed);
}

function firstValid(value: string | null): string {
  if (!value) return "";
  const candidate = value.split(",")[0]?.trim() ?? "";
  return looksLikeIp(candidate) ? candidate : "";
}

/** Prefer Cloudflare / validated proxy headers, then the nearest X-Forwarded-For hop. */
export function trustedClientAddress(request: Request): string {
  const cf = firstValid(request.headers.get("cf-connecting-ip"));
  if (cf) return cf;
  const trueClient = firstValid(request.headers.get("true-client-ip"));
  if (trueClient) return trueClient;
  const realIp = firstValid(request.headers.get("x-real-ip"));
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const nearest = hops[hops.length - 1];
    if (nearest && looksLikeIp(nearest)) return nearest;
    if (nearest) return nearest.slice(0, 64);
  }
  return "local";
}

export function clientKey(request: Request, scope: string): string {
  return `${scope}:${trustedClientAddress(request)}`;
}

export function accountKey(scope: string, email: string): string {
  return `${scope}:account:${email.trim().toLowerCase()}`;
}

/**
 * Atomically increments a rate-limit window. Returns true when the request is allowed.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const resetAt = new Date(now + windowMs).toISOString();
  const nowIso = new Date(now).toISOString();
  const rows = await sql<{ count: number | string }>(
    `insert into rate_limit_windows (key, count, reset_at) values ($1, 1, $2)
     on conflict (key) do update set
       count = case when rate_limit_windows.reset_at <= $3 then 1 else rate_limit_windows.count + 1 end,
       reset_at = case when rate_limit_windows.reset_at <= $3 then excluded.reset_at else rate_limit_windows.reset_at end
     returning count`,
    [key, resetAt, nowIso],
  );
  return Number(rows[0]?.count ?? 1) <= limit;
}

export async function enforceGlobalApiThrottle(request: Request): Promise<void> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/")) return;
  if (path === "/api/health") return;
  const allowed = await rateLimit(clientKey(request, "api"), 300, 60 * 1000);
  if (!allowed) {
    const { HttpError } = await import("./validate");
    throw new HttpError(429, "Too many requests. Try again in a minute.");
  }
}
