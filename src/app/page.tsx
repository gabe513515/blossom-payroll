import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/HomeDashboard";
import { JsonLd } from "@/components/JsonLd";
import { LandingPage } from "@/components/LandingPage";
import { sessionFromCookies, signedIn } from "@/lib/public-session";
import { homeMetadata, landingJsonLd } from "@/lib/seo";
import { isSuperAdminEmail } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = homeMetadata();

export default async function HomePage() {
  const session = await sessionFromCookies();
  if (session && isSuperAdminEmail(session.email, session.emailVerified)) redirect("/admin");
  if (await signedIn()) return <HomeDashboard />;
  return (
    <>
      <JsonLd data={landingJsonLd()} />
      <LandingPage />
    </>
  );
}
