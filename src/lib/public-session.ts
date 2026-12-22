import { cookies, headers } from "next/headers";
import { DEV_VIEWER } from "../../cursor/identity.dev";
import { readSession } from "@/lib/session";
import { SITE_URL } from "@/lib/site";

export async function sessionFromCookies() {
  const cookieStore = await cookies();
  const cookie = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  return readSession(new Request(SITE_URL, { headers: { cookie } }));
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
  if (headerList.get("x-cursor-identity") || headerList.get("x-cursor-identity-v2")) return true;
  return Boolean(await sessionFromCookies());
}

/** Signed-out visitors see the public POS product page. Signed-in users keep PosDesk. */
export function posPageKind(isSignedIn: boolean): "public" | "desk" {
  return isSignedIn ? "desk" : "public";
}
