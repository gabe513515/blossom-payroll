import { HttpError } from "./validate";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const CSRF_EXEMPT_PATHS = new Set([
  "/api/billing/webhook",
  "/api/payroll/check/webhook",
  "/api/health",
  "/api/cron/tax-reminders",
  "/api/cron/workforce-reminders",
  "/api/payroll/auto-run",
  "/api/reminders/payroll",
  "/api/reminders/recovery",
]);

function requestPath(request: Request): string {
  try {
    return new URL(request.url).pathname;
  } catch {
    return "";
  }
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function csrfExempt(request: Request): boolean {
  return CSRF_EXEMPT_PATHS.has(requestPath(request));
}

export function sameOriginAllowed(request: Request): boolean {
  try {
    assertSameOrigin(request);
    return true;
  } catch {
    return false;
  }
}

export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  if (csrfExempt(request)) return;
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const allowed = new Set<string>([url.origin]);
  if (host) {
    allowed.add(`https://${host}`);
    if (!isProduction()) allowed.add(`http://${host}`);
  }
  const candidate = origin || referer;
  if (!candidate) {
    if (!isProduction()) return;
    throw new HttpError(403, "This request is missing a trusted origin.");
  }
  let candidateUrl: URL;
  try {
    candidateUrl = new URL(candidate);
  } catch {
    throw new HttpError(403, "This request origin is invalid.");
  }
  if (isProduction() && candidateUrl.protocol !== "https:") {
    throw new HttpError(403, "This request origin is not allowed.");
  }
  if (![...allowed].some((item) => item === candidateUrl.origin)) {
    throw new HttpError(403, "This request origin is not allowed.");
  }
}

export function guardMutation(request: Request): void {
  assertSameOrigin(request);
}
