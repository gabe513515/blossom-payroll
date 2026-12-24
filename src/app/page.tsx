import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/HomeDashboard";
import { JsonLd } from "@/components/JsonLd";
import { LandingPage } from "@/components/LandingPage";
import { adminViewModeFromCookies, sessionFromCookies, signedIn } from "@/lib/public-session";
import { homeMetadata, landingJsonLd } from "@/lib/seo";
import { isSuperAdminEmail } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = homeMetadata();

export default async function HomePage() {
  const session = await sessionFromCookies();
  if (session && isSuperAdminEmail(session.email, session.emailVerified)) {
    const viewMode = await adminViewModeFromCookies();
    if (viewMode === "admin" || viewMode === null) redirect("/admin");
    if (viewMode === "public") {
      return (
        <>
          <JsonLd data={landingJsonLd()} />
          <LandingPage />
        </>
      );
    }
    return <HomeDashboard />;
  }
  if (await signedIn()) return <HomeDashboard />;
  return (
    <>
      <JsonLd data={landingJsonLd()} />
      <LandingPage />
    </>
  );
}
