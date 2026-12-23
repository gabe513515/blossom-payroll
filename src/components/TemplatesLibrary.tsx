"use client";

import Link from "next/link";
import { useAccess } from "@/components/AccessProvider";
import { PageHeader } from "@/components/ui";
import { OPS_TEMPLATES } from "@/lib/ops-templates";

export function TemplatesLibrary() {
  const access = useAccess();
  return (
    <div>
      <PageHeader
        eyebrow="Free join bonus"
        title="Operations Templates Library"
        description={`Printable Letter/Landscape sheets and CSV downloads for ${access.companyName || "this company"}. Each template fills in the company name automatically.`}
      />
      <div className="grid gap-3 md:grid-cols-2">
        {OPS_TEMPLATES.map((template) => (
          <article key={template.slug} className="flex flex-col rounded-3xl border border-line bg-white p-5">
            <Link href={`/templates/${template.slug}`} className="block">
              <h2 className="font-display text-2xl text-pine-deep">{template.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{template.summary}</p>
            </Link>
            <div className="mt-4">
              <Link
                href={`/templates/${template.slug}`}
                className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-semibold text-white"
              >
                Preview template
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
