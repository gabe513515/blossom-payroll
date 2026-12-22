import type { Metadata } from "next";
import { TemplatesLibrary } from "@/components/TemplatesLibrary";
import { TemplatesPublicPage } from "@/components/TemplatesPublicPage";
import { signedIn } from "@/lib/public-session";
import { pageMetadata } from "@/lib/seo";
import { OPS_BONUS_SUMMARY, OPS_BONUS_TITLE } from "@/lib/ops-templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: OPS_BONUS_TITLE,
  description: OPS_BONUS_SUMMARY,
  path: "/templates",
});

export default async function TemplatesPage() {
  if (await signedIn()) return <TemplatesLibrary />;
  return <TemplatesPublicPage />;
}
