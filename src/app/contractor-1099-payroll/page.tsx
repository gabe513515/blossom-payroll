import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import { absoluteUrl, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "W-2 & 1099 Contractor Payroll in One Flat-Rate Workspace";
const DESCRIPTION =
  "Pay W-2 employees and 1099 contractors in one flat-rate workspace from $49/mo. Year-end 1099-NEC summaries, pay history, and portal access included.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/contractor-1099-payroll",
});

const CONTRACTOR_HIGHLIGHTS = [
  {
    title: "No per-contractor surcharges",
    body: "Keep W-2 staff and 1099 independent contractors in the same flat-rate plan: Starter is $49/mo (up to 15 people), Growth is $99/mo (up to 50), and Scale is $199/mo (unlimited).",
  },
  {
    title: "Year-end 1099-NEC summaries",
    body: "Track nonemployee compensation across every pay run and export clean year-end 1099-NEC totals for your business or CPA when tax season arrives.",
  },
  {
    title: "Clear contractor pay history & portal access",
    body: "Contractors can sign straight into the dedicated Employee & Contractor Portal (with zero company setup) to review their payment records, schedules, and year-end totals.",
  },
  {
    title: "NACHA .ach files & printable checks",
    body: "Pay both W-2 employees and 1099 contractors on the same payday using bank-ready NACHA .ach upload files or printable voucher checks.",
  },
];

const CLASSIFICATION_POINTS = [
  "W-2 employees have federal income tax, Social Security, and Medicare withholding calculated on each pay stub.",
  "1099 independent contractors receive gross nonemployee compensation without W-2 payroll tax withholding, tracked toward year-end 1099-NEC totals.",
  "Worker classification depends on federal IRS rules and applicable state law. Always confirm W-2 vs. 1099 status with a qualified CPA or employment attorney.",
];

export default function Contractor1099PayrollPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/contractor-1099-payroll"),
    isPartOf: { "@type": "WebSite", name: "Blossom Payroll", url: SITE_URL },
    publisher: organizationJsonLd(),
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
              <p className="font-display text-xl text-pine-deep">W-2 &amp; 1099 Payroll</p>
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">W-2 + 1099 Contractor Payroll</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Pay W-2 employees and 1099 contractors in one flat-rate workspace
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted">
            Stop juggling separate spreadsheets or paying extra per-contractor fees. Blossom Payroll keeps your W-2 crew
            and 1099 contractors together starting at $49/mo, with year-end 1099-NEC summaries, pay history, NACHA .ach
            exports, printable checks, and portal access included.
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
            Questions about setting up a mixed W-2 and 1099 team? Call Gabriel at{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">432-994-5563</a> or{" "}
            <Link href="/#walkthrough" className="font-semibold text-pine-deep underline">request a walkthrough</Link>.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {CONTRACTOR_HIGHLIGHTS.map((item) => (
            <article key={item.title} className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">{item.title}</h2>
              <p className="mt-2.5 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-[2rem] border border-line bg-white p-6 sm:p-8">
          <h2 className="font-display text-3xl text-pine-deep">W-2 vs. 1099 worker classification note</h2>
          <ul className="mt-4 grid gap-3 text-sm leading-6 text-pine-deep">
            {CLASSIFICATION_POINTS.map((point) => (
              <li key={point} className="rounded-2xl bg-paper px-4 py-3">
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup?plan=growth" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
              Start on Growth ($99/mo)
            </Link>
            <Link href="/texas-small-business-payroll" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
              Texas Small-Business Payroll
            </Link>
            <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
              Compare flat-rate pricing
            </Link>
          </div>
        </section>

        <section className="mt-8 rounded-3xl border border-line bg-white p-5 text-xs leading-6 text-muted">
          <p className="font-semibold text-pine-deep">Disclaimer: not legal or tax advice</p>
          <p className="mt-1">
            Blossom Payroll generates pay records, NACHA .ach files, printable checks, and 1099-NEC summary worksheets.
            Your business or CPA is responsible for worker classification decisions and filing Forms 1099-NEC with the
            IRS. {FOOTER_DISCLAIMER}
          </p>
        </section>
              <WalkthroughLeadSection source="https://blossompayroll.com/contractor-1099-payroll" idPrefix="contractor-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
