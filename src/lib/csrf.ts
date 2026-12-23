import { HttpError } from "./validate";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const url = new URL(request.url);
  if (url.pathname === "/api/billing/webhook" || url.pathname === "/api/payroll/check/webhook" || url.pathname === "/api/health" || url.pathname === "/api/payroll/auto-run") return;
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const allowed = new Set<string>([url.origin]);
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  const candidate = origin || referer;
  if (!candidate) {
    if (process.env.NODE_ENV !== "production") return;
    throw new HttpError(403, "This request is missing a trusted origin.");
  }
  let candidateOrigin = "";
  try {
    candidateOrigin = new URL(candidate).origin;
  } catch {
    throw new HttpError(403, "This request origin is invalid.");
  }
  if (![...allowed].some((item) => item === candidateOrigin)) {
    throw new HttpError(403, "This request origin is not allowed.");
  }
}
