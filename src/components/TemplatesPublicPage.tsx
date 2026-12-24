import Image from "next/image";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { TemplateSheet } from "@/components/TemplateSheet";
import { OPS_BONUS_SUMMARY, OPS_BONUS_TITLE, OPS_TEMPLATES, opsTemplateBySlug } from "@/lib/ops-templates";

export function TemplatesPublicPage({ previewSlug }: { previewSlug?: string }) {
  const preview = previewSlug ? opsTemplateBySlug(previewSlug) : undefined;

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex min-h-11 items-center gap-3">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll"
            width={56}
            height={56}
            className="h-14 w-14 rounded-2xl object-cover"
            priority
          />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap gap-2 sm:flex sm:flex-wrap sm:items-center [&>*]:shrink-0">
<Link href="/why-us" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Why Us
          </Link>
                    <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Payroll plans
          </Link>
          <Link href="/pos" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            POS add-on
          </Link>
          <Link href="/signin" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Start a plan
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Free Join Bonus</p>
              <h1 className="mt-3 font-display text-4xl leading-tight sm:text-6xl">Operations Templates Library</h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">{OPS_BONUS_SUMMARY}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
                  Start a Blossom Payroll plan
                </Link>
                <a href="#included" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  See what is included
                </a>
              </div>
            </div>
            <div className="grid place-items-center">
              <Image src="/blossom-logo.jpg" alt="Cherry blossom tree" width={300} height={300} className="h-48 w-48 rounded-[1.75rem] object-cover sm:h-64 sm:w-64" />
            </div>
          </div>
        </div>
      </section>

      {preview ? (
        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
          <article className="rounded-3xl border border-line bg-white p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Preview</p>
            <h2 className="mt-2 font-display text-3xl text-pine-deep">{preview.title}</h2>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">{preview.summary}</p>
            <p className="mt-3 text-sm leading-6 text-muted">
              This is the actual sheet. Signed-in company admins and managers get it with their company name in the
              header, can print it or save it as PDF, and can download a CSV that opens in Excel or Google Sheets.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                Start a plan to get the library
              </Link>
              <Link href="/templates" className="inline-flex min-h-12 items-center rounded-full border border-line px-5 text-sm font-semibold text-pine-deep">
                Back to all templates
              </Link>
            </div>
          </article>
        </section>
      ) : null}

      {preview ? (
        <section id="template-preview" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-label={preview.title + " preview"}>
          <TemplateSheet slug={preview.slug} preview />
        </section>
      ) : null}

      <section id="included" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">{OPS_BONUS_TITLE}</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          These six templates are included free with every Blossom Payroll plan. There is no extra templates fee.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {OPS_TEMPLATES.map((template) => (
            <article key={template.slug} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{template.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{template.summary}</p>
              <Link href={`/templates/${template.slug}#template-preview`} className="mt-4 inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep">
                Preview this template
              </Link>
            </article>
          ))}
        </div>
        <div className="mt-6">
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
            Join and get the library
          </Link>
        </div>
      </section>

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
  );
}
