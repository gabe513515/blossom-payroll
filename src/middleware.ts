import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_EXACT = new Set(["/", "/signin", "/signup", "/verify", "/robots.txt", "/sitemap.xml", "/og.jpg", "/manifest.webmanifest"]);
const PUBLIC_PREFIXES = ["/signin", "/signup", "/verify", "/api/auth/", "/api/billing/webhook", "/manifest.webmanifest", "/icon", "/apple-touch-icon", "/blossom-logo"];

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function middleware(request: NextRequest) {
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") === "") return NextResponse.next();
  if (isPublic(request.nextUrl.pathname)) return NextResponse.next();
  const signedIn =
    request.cookies.has("blossom_session") ||
    request.headers.has("x-cursor-identity") ||
    request.headers.has("x-cursor-identity-v2");
  if (signedIn) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  const signIn = request.nextUrl.clone();
  signIn.pathname = "/signin";
  signIn.search = "";
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
