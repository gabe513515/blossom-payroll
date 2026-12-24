import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import { absoluteUrl, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "Texas Small-Business Payroll Software";
const DESCRIPTION =
  "Flat-rate Texas small-business payroll from $49/mo. No state income tax, TWC wage tracking notes, NACHA .ach files, checks, EFTPS & Employee Portal.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/texas-small-business-payroll",
});

const TEXAS_HIGHLIGHTS = [
  {
    title: "Built for Texas payroll rules",
    body: "Texas has no state personal income tax, so your pay register focuses on federal income tax withholding, Social Security, Medicare, and clear gross-to-net pay stubs without unnecessary state-tax clutter.",
  },
  {
    title: "Texas Workforce Commission (TWC) wage tracking notes",
    body: "Keep quarterly wage totals organized per employee so you or your CPA can reference Texas Workforce Commission (TWC) unemployment wage thresholds and file state reports on time.",
  },
  {
    title: "Flat pricing with no per-employee surprises",
    body: "Starter is $49/mo (up to 15 employees), Growth is $99/mo (up to 50), and Scale is $199/mo (unlimited). Save 2 months with annual billing ($490, $990, or $1,990/yr).",
  },
  {
    title: "Self-service NACHA .ach, checks & EFTPS summaries",
    body: "Download bank-ready NACHA .ach files to upload to your Texas business bank, print voucher checks, and review per-run EFTPS federal tax deposit summaries plus Form 941/940 worksheets.",
  },
];

const TEXAS_WORKFLOW = [
  "Approve geofenced time-clock hours, meal breaks, and FLSA 40-hour overtime in one screen.",
  "Run weekly or biweekly payroll and publish printable pay stubs to the dedicated Employee Portal.",
  "Export your NACHA .ach file or printable voucher checks and use the EFTPS summary to submit deposits with your bank or CPA.",
];

export default function TexasSmallBusinessPayrollPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/texas-small-business-payroll"),
    isPartOf: { "@type": "WebSite", name: "Blossom Payroll", url: SITE_URL },
    publisher: organizationJsonLd(),
    areaServed: "Texas",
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
              <p className="font-display text-xl text-pine-deep">Texas Small Business</p>
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/employee" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium text-pine-deep">
              Employee Portal
            </Link>
            <Link href="/signin" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium text-pine-deep">
              Sign in
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-semibold text-white">
              Start workspace
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <section className="rounded-[2rem] border border-line bg-white p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Texas Small-Business Payroll</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Flat-rate payroll built for Texas small businesses
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted">
            Run payroll for your Texas crew without per-employee fees. Starting at $49/mo for up to 15 employees, with
            no Texas state income tax clutter, organized quarterly wage totals for TWC reporting, NACHA .ach bank files,
            printable checks, EFTPS deposit summaries, and a dedicated Employee Portal included.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
              Create your company workspace
            </Link>
            <Link href="/calculator" className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-paper px-6 text-sm font-semibold text-pine-deep">
              Estimate your payroll cost
            </Link>
            <a href="tel:4329945563" className="inline-flex min-h-12 items-center justify-center rounded-full border border-copper/40 bg-[#fff7fb] px-6 text-sm font-semibold text-copper">
              Call 432-994-5563
            </a>
          </div>
          <p className="mt-4 text-xs text-muted">
            Want a quick walkthrough with a real person in Texas? Call Gabriel directly at{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">432-994-5563</a> or{" "}
            <Link href="/#walkthrough" className="font-semibold text-pine-deep underline">request a walkthrough</Link>.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {TEXAS_HIGHLIGHTS.map((item) => (
            <article key={item.title} className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">{item.title}</h2>
              <p className="mt-2.5 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-[2rem] border border-line bg-white p-6 sm:p-8">
          <h2 className="font-display text-3xl text-pine-deep">How Texas employers run payday in Blossom</h2>
          <ol className="mt-4 grid gap-3 text-sm leading-6 text-pine-deep sm:grid-cols-3">
            {TEXAS_WORKFLOW.map((step, index) => (
              <li key={step} className="rounded-2xl bg-paper px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">Step {index + 1}</p>
                <p className="mt-1">{step}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup?plan=starter" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
              Start on Starter ($49/mo)
            </Link>
            <Link href="/midland-odessa-payroll" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
              Midland &amp; Odessa Payroll
            </Link>
            <Link href="/contractor-1099-payroll" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
              W-2 &amp; 1099 Contractor Payroll
            </Link>
          </div>
        </section>

        <section className="mt-8 rounded-3xl border border-line bg-white p-5 text-xs leading-6 text-muted">
          <p className="font-semibold text-pine-deep">Important payroll &amp; tax compliance note</p>
          <p className="mt-1">
            Blossom Payroll generates pay calculations, NACHA .ach files, printable checks, and EFTPS / quarterly wage
            worksheets for your records. Your business or CPA handles bank uploads, federal EFTPS deposits, and Texas
            Workforce Commission (TWC) filings. {FOOTER_DISCLAIMER}
          </p>
        </section>
              <WalkthroughLeadSection source="https://blossompayroll.com/texas-small-business-payroll" idPrefix="texas-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
