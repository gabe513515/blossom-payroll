import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/HomeDashboard";
import { LandingPage } from "@/components/LandingPage";
import { DEV_VIEWER } from "../../cursor/identity.dev";
import { readSession } from "@/lib/session";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { isSuperAdminEmail } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "Blossom Payroll",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

async function sessionFromCookies() {
  const cookieStore = await cookies();
  const cookie = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  return readSession(new Request(SITE_URL, { headers: { cookie } }));
}

async function signedIn(): Promise<boolean> {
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

export default async function HomePage() {
  const session = await sessionFromCookies();
  if (session && isSuperAdminEmail(session.email, session.emailVerified)) redirect("/admin");
  if (await signedIn()) return <HomeDashboard />;
  return <LandingPage />;
}
