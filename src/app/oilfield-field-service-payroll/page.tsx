import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import { absoluteUrl, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "Oilfield & Field-Service Payroll Software";
const DESCRIPTION =
  "Flat-rate Permian Basin oilfield and field-service payroll from $49/mo. Mobile time clock, overtime, W-2 & 1099 crews, NACHA .ach, checks & Employee Portal.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/oilfield-field-service-payroll",
});

const HIGHLIGHTS = [
  {
    title: "Built for Permian Basin & field-service crews",
    body: "Track mobile clock-ins with optional GPS job-site checks across Midland, Odessa, and West Texas yards so office managers review accurate hours without chasing paper tickets.",
  },
  {
    title: "FLSA 40-hour overtime & shift tracking",
    body: "Long field hitches mean heavy overtime. Blossom Payroll calculates regular and 1.5x overtime hours automatically from approved timesheets and flows them straight into every pay stub.",
  },
  {
    title: "Pay W-2 employees and 1099 contractors together",
    body: "Run payroll for W-2 crew members alongside 1099 independent contractors in the same workspace, with clear pay summaries and year-end 1099-NEC worksheets for your CPA.",
  },
  {
    title: "Flat pricing from $49/mo + NACHA .ach & checks",
    body: "No per-employee fees as your crew scales: Starter $49/mo (up to 15), Growth $99/mo (up to 50), or Scale $199/mo (unlimited). Export NACHA .ach bank files, print voucher checks, and give crews the Employee Portal.",
  },
];

const WORKFLOW = [
  "Crews clock in from their phone on site and check their upcoming shift schedule in the Employee Portal.",
  "Supervisors approve timesheets and overtime in minutes, then run weekly or biweekly payroll.",
  "Download your NACHA .ach file for your business bank, print voucher checks, or export an Accounting Journal Entry CSV for your bookkeeper.",
];

export default function OilfieldFieldServicePayrollPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/oilfield-field-service-payroll"),
    isPartOf: { "@type": "WebSite", name: "Blossom Payroll", url: SITE_URL },
    publisher: organizationJsonLd(),
    areaServed: "Permian Basin, Texas",
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-pine-deep">
      <JsonLd data={jsonLd} />

      <header className="border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/blossom-logo.jpg"
              alt="Blossom Payroll logo"
              width={44}
              height={44}
              className="h-11 w-11 rounded-2xl object-cover"
              priority
            />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
              <p className="font-display text-xl text-pine-deep">Oilfield &amp; Field Service</p>
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/calculator"
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
            >
              Savings calculator
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
            >
              Start flat-rate payroll
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <section className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">
            Permian Basin · Energy · Field Crews
          </p>
          <h1 className="mt-3 font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Flat-rate payroll &amp; mobile time clock for oilfield and field-service crews.
          </h1>
          <p className="mt-4 text-base leading-7 text-muted sm:text-lg">
            Stop paying per-worker fees every time you staff up for a job. Blossom Payroll gives Permian Basin oilfield,
            energy, and field-service operators one flat monthly price starting at $49/month with overtime math, W-2 and
            1099 tracking, NACHA .ach bank files, printable checks, and a dedicated Employee Portal.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white"
            >
              Get started from $49/mo
            </Link>
            <a
              href="tel:4329945563"
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep"
            >
              Call 432-994-5563
            </a>
          </div>
        </section>

        <section className="mt-12 grid gap-4 md:grid-cols-2">
          {HIGHLIGHTS.map((item) => (
            <article key={item.title} className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="mt-10 rounded-3xl border border-line bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Field-to-payday workflow</p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">From job-site punch to payday in 3 steps</h2>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {WORKFLOW.map((step, index) => (
              <li key={step} className="rounded-2xl border border-line bg-paper p-4 text-sm leading-6 text-muted">
                <span className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-pine text-xs font-semibold text-white">
                  {index + 1}
                </span>
                <p>{step}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-xs leading-5 text-muted">{FOOTER_DISCLAIMER}</p>
        </section>
              <WalkthroughLeadSection source="https://blossompayroll.com/oilfield-field-service-payroll" idPrefix="oilfield-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
