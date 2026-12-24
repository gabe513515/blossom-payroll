import type { Metadata } from "next";
import { TemplatesLibrary } from "@/components/TemplatesLibrary";
import { TemplatesPublicPage } from "@/components/TemplatesPublicPage";
import { signedInForAppPage } from "@/lib/public-session";
import { pageMetadata } from "@/lib/seo";
import { OPS_BONUS_TITLE } from "@/lib/ops-templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: OPS_BONUS_TITLE,
  description:
    "Free printable and live operations templates included with every Blossom Payroll plan: hourly bin charts, maintenance logs, shift checklists, and more.",
  path: "/templates",
});

export default async function TemplatesPage() {
  if (await signedInForAppPage()) return <TemplatesLibrary />;
  return <TemplatesPublicPage />;
}
