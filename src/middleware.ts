import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { contentSecurityPolicy, newCspNonce } from "@/lib/csp";
import { CSRF_EXEMPT_PATHS, sameOriginAllowed } from "@/lib/csrf";
import { isPosHostname, posSubdomainRewritePath } from "@/lib/pos-host";
import { isKnownAppPath } from "@/lib/public-paths";
import { publicRedirectFor } from "@/lib/public-redirects";
import { NOINDEX_ROBOTS_TAG, shouldNoIndexPath } from "@/lib/noindex-paths";
import { evaluateWafRequest } from "@/lib/waf";

const STRICT_HSTS = "max-age=63072000; includeSubDomains; preload";

const PUBLIC_EXACT = new Set([
  "/",
  "/why-us",
  "/about",
  "/switch",
  "/employee",
  "/midland-odessa-payroll",
  "/restaurant-retail-payroll-pos",
  "/texas-small-business-payroll",
  "/contractor-1099-payroll",
  "/oilfield-field-service-payroll",
  "/salon-barbershop-auto-shop-payroll",
  "/pos",
  "/templates",
  "/calculator",
  "/compare",
  "/trust",
  "/status",
  "/signin",
  "/signup",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/dpa",
  "/ach-authorization",
  "/safeguards",
  "/whats-new",
  "/pricing",
  "/login",
  "/robots.txt",
  "/sitemap.xml",
  "/og.jpg",
  "/favicon.ico",
  "/manifest.webmanifest",
]);
const PUBLIC_PREFIXES = [
  "/signin",
  "/signup",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/dpa",
  "/ach-authorization",
  "/safeguards",
  "/onboarding",
  "/careers",
  "/apply",
  "/templates",
  "/api/auth/",
  "/api/hire-onboarding/",
  "/api/self-onboarding/",
  "/api/careers",
  "/api/apply",
  "/api/cron/tax-reminders",
  "/api/cron/workforce-reminders",
  "/api/payroll/auto-run",
  "/api/reminders/payroll",
  "/api/reminders/recovery",
  "/api/billing/webhook",
  "/api/payroll/check/webhook",
  "/api/health",
  "/api/feedback",
  "/api/leads",
  "/manifest.webmanifest",
  "/icon",
  "/apple-touch-icon",
  "/blossom-logo",
];

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

function signedIn(request: NextRequest): boolean {
  if (request.cookies.has("blossom_session")) return true;
  if (process.env.NODE_ENV === "production") return false;
  return request.headers.has("x-cursor-identity") || request.headers.has("x-cursor-identity-v2");
}

function signInRedirect(request: NextRequest) {
  const signIn = request.nextUrl.clone();
  signIn.pathname = "/signin";
  signIn.search = "";
  return NextResponse.redirect(signIn);
}

function originAllowed(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (!request.nextUrl.pathname.startsWith("/api/")) return true;
  if (CSRF_EXEMPT_PATHS.has(request.nextUrl.pathname)) return true;
  if (
    request.nextUrl.pathname === "/api/reminders/payroll" ||
    request.nextUrl.pathname === "/api/reminders/recovery"
  ) {
    return true;
  }
  return sameOriginAllowed(request);
}

function posRewrite(request: NextRequest): NextResponse | null {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!isPosHostname(host)) return null;
  const rewritten = posSubdomainRewritePath(request.nextUrl.pathname);
  if (!rewritten) return null;
  const url = request.nextUrl.clone();
  url.pathname = rewritten;
  return NextResponse.rewrite(url);
}

function applySecurityHeaders(response: NextResponse, nonce: string): NextResponse {
  response.headers.set("Content-Security-Policy", contentSecurityPolicy(nonce));
  response.headers.set("Strict-Transport-Security", STRICT_HSTS);
  response.headers.set("x-nonce", nonce);
  return response;
}

export function middleware(request: NextRequest) {
  const nonce = newCspNonce();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  const response = routeRequest(request, requestHeaders);
  if (shouldNoIndexPath(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", NOINDEX_ROBOTS_TAG);
  }
  return applySecurityHeaders(response, nonce);
}

function routeRequest(request: NextRequest, requestHeaders: Headers) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const waf = evaluateWafRequest({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    userAgent: request.headers.get("user-agent"),
    host,
  });
  if (waf.action === "block") {
    return NextResponse.json(
      { error: "Forbidden", rule: waf.rule },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  if (waf.action === "redirect") {
    return NextResponse.redirect(waf.location, 301);
  }

  if (!originAllowed(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  const redirect = publicRedirectFor(request.nextUrl.pathname);
  if (redirect) {
    const url = request.nextUrl.clone();
    url.pathname = redirect.pathname;
    url.hash = redirect.hash ?? "";
    return NextResponse.redirect(url, 308);
  }

  const incomingPath = request.nextUrl.pathname;
  const pathname =
    isPosHostname(host) && (incomingPath === "/" || incomingPath === "") ? "/pos" : incomingPath;
  const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const adminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  if ((adminPage || adminApi) && !signedIn(request)) {
    if (adminApi) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return signInRedirect(request);
  }

  const rewrite = posRewrite(request);
  const next = () => rewrite ?? NextResponse.next({ request: { headers: requestHeaders } });

  if (isPublic(pathname)) return next();
  if (!pathname.startsWith("/api/") && !isKnownAppPath(pathname)) return next();
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") === "") {
    if (pathname.startsWith("/api/") || signedIn(request) || pathname === "/admin") return next();
    return next();
  }
  if (signedIn(request)) return next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return signInRedirect(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
