const windows = new Map<string, { count: number; resetAt: number }>();
const MAX_WINDOWS = 4000;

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

function prune(now: number) {
  for (const [key, value] of windows) {
    if (value.resetAt <= now) windows.delete(key);
  }
  while (windows.size > MAX_WINDOWS) {
    const oldest = windows.keys().next().value;
    if (oldest == null) break;
    windows.delete(oldest);
  }
}

export function clientKey(request: Request, scope: string): string {
  return `${scope}:${trustedClientAddress(request)}`;
}

export function accountKey(scope: string, email: string): string {
  return `${scope}:account:${email.trim().toLowerCase()}`;
}

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (windows.size > MAX_WINDOWS / 2) prune(now);
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    if (windows.size > MAX_WINDOWS) prune(now);
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}
