import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_EXACT = new Set([
  "/",
  "/signin",
  "/signup",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/robots.txt",
  "/sitemap.xml",
  "/og.jpg",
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
  "/api/auth/",
  "/api/hire-onboarding/",
  "/api/careers",
  "/api/apply",
  "/api/payroll/auto-run",
  "/api/billing/webhook",
  "/api/health",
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
    request.nextUrl.pathname === "/api/health" ||
    request.nextUrl.pathname === "/api/payroll/auto-run"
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

export function middleware(request: NextRequest) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  const pathname = request.nextUrl.pathname;
  const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const adminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  if ((adminPage || adminApi) && !signedIn(request)) {
    if (adminApi) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return signInRedirect(request);
  }

  if (isPublic(pathname)) return NextResponse.next();
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") === "") {
    if (pathname.startsWith("/api/") || signedIn(request) || pathname === "/admin") return NextResponse.next();
    return NextResponse.next();
  }
  if (signedIn(request)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return signInRedirect(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
