import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_EXACT = new Set(["/", "/signin", "/signup", "/verify", "/robots.txt", "/sitemap.xml", "/og.jpg", "/manifest.webmanifest"]);
const PUBLIC_PREFIXES = ["/signin", "/signup", "/verify", "/onboarding", "/api/auth/", "/api/hire-onboarding/", "/api/billing/webhook", "/manifest.webmanifest", "/icon", "/apple-touch-icon", "/blossom-logo"];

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

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const adminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  if ((adminPage || adminApi) && !signedIn(request)) {
    if (adminApi) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return signInRedirect(request);
  }

  if ((process.env.CURSOR_APP_ID?.trim() ?? "") === "") return NextResponse.next();
  if (isPublic(pathname)) return NextResponse.next();
  if (signedIn(request)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  return signInRedirect(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
