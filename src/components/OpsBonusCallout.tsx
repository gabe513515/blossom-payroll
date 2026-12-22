import Link from "next/link";
import { OPS_BONUS_SUMMARY, OPS_BONUS_TITLE, OPS_TEMPLATES } from "@/lib/ops-templates";

export function OpsBonusCallout({ compact = false }: { compact?: boolean }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
      <div className="overflow-hidden rounded-[2rem] border border-line bg-white">
        <div className="bg-pine-deep px-6 py-7 text-white sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Included at no extra cost</p>
          <h2 className="mt-2 font-display text-3xl leading-tight sm:text-4xl">{OPS_BONUS_TITLE}</h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-white/85 sm:text-base">{OPS_BONUS_SUMMARY}</p>
        </div>
        <div className={`grid gap-3 p-5 ${compact ? "md:grid-cols-2" : "md:grid-cols-2 lg:grid-cols-3"}`}>
          {OPS_TEMPLATES.map((template) => (
            <article key={template.slug} className="rounded-3xl bg-paper p-4">
              <h3 className="font-medium text-pine-deep">{template.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{template.summary}</p>
            </article>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 border-t border-line px-5 py-5">
          <Link href="/templates" className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
            Preview the free templates
          </Link>
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep">
            Start a Blossom Payroll plan
          </Link>
        </div>
      </div>
    </section>
  );
}
