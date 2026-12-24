import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isPosHostname, posSubdomainRewritePath } from "@/lib/pos-host";
import { isKnownAppPath } from "@/lib/public-paths";
import { publicRedirectFor } from "@/lib/public-redirects";
import { NOINDEX_ROBOTS_TAG, shouldNoIndexPath } from "@/lib/noindex-paths";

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
  "/onboarding",
  "/careers",
  "/apply",
  "/templates",
  "/api/auth/",
  "/api/hire-onboarding/",
  "/api/careers",
  "/api/apply",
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
  return (
    request.cookies.has("blossom_session") ||
    request.headers.has("x-cursor-identity") ||
    request.headers.has("x-cursor-identity-v2")
  );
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
  if (
    request.nextUrl.pathname === "/api/billing/webhook" ||
    request.nextUrl.pathname === "/api/payroll/check/webhook" ||
    request.nextUrl.pathname === "/api/health" ||
    request.nextUrl.pathname === "/api/payroll/auto-run" ||
    request.nextUrl.pathname === "/api/reminders/payroll" ||
    request.nextUrl.pathname === "/api/reminders/recovery"
  ) {
    return true;
  }
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const candidate = origin || referer;
  if (!candidate) return process.env.NODE_ENV !== "production";
  try {
    const candidateHost = new URL(candidate).host;
    return candidateHost === host || candidateHost === request.nextUrl.host;
  } catch {
    return false;
  }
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

export function middleware(request: NextRequest) {
  const response = routeRequest(request);
  if (shouldNoIndexPath(request.nextUrl.pathname)) {
    response.headers.set("X-Robots-Tag", NOINDEX_ROBOTS_TAG);
  }
  return response;
}

function routeRequest(request: NextRequest) {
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

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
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

  if (isPublic(pathname)) return rewrite ?? NextResponse.next();
  if (!pathname.startsWith("/api/") && !isKnownAppPath(pathname)) return rewrite ?? NextResponse.next();
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") === "") {
    if (pathname.startsWith("/api/") || signedIn(request) || pathname === "/admin") return rewrite ?? NextResponse.next();
    return rewrite ?? NextResponse.next();
  }
  if (signedIn(request)) return rewrite ?? NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return signInRedirect(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
