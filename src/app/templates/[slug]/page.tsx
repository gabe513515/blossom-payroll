import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TemplateSheet } from "@/components/TemplateSheet";
import { TemplatesPublicPage } from "@/components/TemplatesPublicPage";
import { isOpsTemplateSlug, opsTemplateBySlug, type OpsTemplateSlug } from "@/lib/ops-templates";
import { signedInForAppPage } from "@/lib/public-session";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const template = opsTemplateBySlug(slug);
  if (!template) return { title: "Operations template" };
  return pageMetadata({
    title: template.title,
    description: template.summary,
    path: `/templates/${template.slug}`,
  });
}

export default async function TemplateDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isOpsTemplateSlug(slug)) notFound();
  if (await signedInForAppPage()) return <TemplateSheet slug={slug as OpsTemplateSlug} />;
  return <TemplatesPublicPage previewSlug={slug} />;
}
