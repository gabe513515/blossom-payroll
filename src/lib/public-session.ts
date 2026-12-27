import { cookies, headers } from "next/headers";
import { DEV_VIEWER } from "../../cursor/identity.dev";
import { readAdminViewCookie, type AdminViewMode } from "@/lib/admin-view";
import { readSession } from "@/lib/session";
import { SITE_URL } from "@/lib/site";
import { isSuperAdminEmail } from "@/lib/super-admin-emails";

async function cookieRequest(): Promise<Request> {
  const cookieStore = await cookies();
  const cookie = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  return new Request(SITE_URL, { headers: { cookie } });
}

export async function sessionFromCookies() {
  return readSession(await cookieRequest());
}

export async function adminViewModeFromCookies(): Promise<AdminViewMode | null> {
  const request = await cookieRequest();
  const session = await readSession(request);
  if (!session || !isSuperAdminEmail(session.email, session.emailVerified)) return null;
  const view = readAdminViewCookie(request);
  if (view && view.sub === session.sub) return view.mode;
  return "admin";
}

export async function signedIn(): Promise<boolean> {
  // The simulated dev viewer only applies to the local dev server. On a production
  // host such as Render, anonymous visitors must see the public landing page.
  if (
    process.env.NODE_ENV !== "production" &&
    !process.env.CURSOR_APP_ID &&
    !process.env.VERCEL &&
    DEV_VIEWER
  )
    return true;
  const headerList = await headers();
  if (process.env.NODE_ENV !== "production" && (headerList.get("x-cursor-identity") || headerList.get("x-cursor-identity-v2"))) return true;
  return Boolean(await sessionFromCookies());
}

/** Public pages treat a Super Admin in Public Site preview mode as a public visitor. */
export async function signedInForAppPage(): Promise<boolean> {
  if ((await adminViewModeFromCookies()) === "public") return false;
  return signedIn();
}

/** Signed-out visitors see the public POS product page. Signed-in users keep PosDesk. */
export function posPageKind(isSignedIn: boolean): "public" | "desk" {
  return isSignedIn ? "desk" : "public";
}
