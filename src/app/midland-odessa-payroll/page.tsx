import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { absoluteUrl, pageMetadata, payrollSoftwareJsonLd } from "@/lib/seo";

const TITLE = "Midland & Odessa Small-Business Payroll";
const DESCRIPTION =
  "Flat-rate payroll built in Midland & Odessa, TX. Plans from $49/mo with NACHA .ach files, printable checks, EFTPS summaries, and an Employee Portal.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/midland-odessa-payroll",
});

const HIGHLIGHTS = [
  {
    title: "Built right here in the Permian Basin",
    body: "Owned and operated in Midland, Texas. When you need help setting up your team or running payroll, call 432-994-5563 and talk to Gabriel or Timothy directly, not a ticket queue.",
  },
  {
    title: "Flat monthly or annual pricing",
    body: "Starter is $49/mo (up to 15 employees), Growth is $99/mo (up to 50), and Scale is $199/mo (unlimited). Save 2 months with annual billing ($490, $990, or $1,990/yr).",
  },
  {
    title: "Self-service NACHA .ach, checks & EFTPS summaries",
    body: "Generate bank-ready NACHA .ach files to upload to your business bank, print payroll checks, and review per-run EFTPS federal deposit summaries and Form 941/940 worksheets.",
  },
  {
    title: "Dedicated Employee Portal included",
    body: "Your crew signs straight into the Employee Portal (no company setup needed) to clock in, check their schedule, review timesheets, download pay stubs, and view year-end W-2 totals.",
  },
];

const LOCAL_FIT = [
  "Oilfield service shops, welding & fabrication crews, and field contractors",
  "Restaurants, cafes, food trucks, bakeries, and catering teams",
  "Local retail shops, salons, barbershops, and storefront teams",
  "Clinics, offices, property services, and growing family businesses",
];

export default function MidlandOdessaPayrollPage() {
  const jsonLd = {
    ...payrollSoftwareJsonLd(),
    url: absoluteUrl("/midland-odessa-payroll"),
    areaServed: ["Midland, TX", "Odessa, TX", "Permian Basin, TX"],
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
              <p className="font-display text-xl text-pine-deep">Midland &amp; Odessa, TX</p>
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Midland &amp; Odessa Small-Business Payroll</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Flat-rate payroll built for Midland &amp; Odessa small businesses
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted">
            Run weekly or biweekly payroll without per-employee fees. Starting at $49/mo for up to 15
            employees, with NACHA .ach bank files, printable checks, EFTPS deposit summaries, time tracking, and a
            dedicated Employee Portal included.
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
            Want to ask about earning your first month free or get a quick local walkthrough? Call Gabriel directly at{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">432-994-5563</a>.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {HIGHLIGHTS.map((item) => (
            <article key={item.title} className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">{item.title}</h2>
              <p className="mt-2.5 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-[2rem] border border-line bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Who it is built for</p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">Made for West Texas employers with real shifts and real crews</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {LOCAL_FIT.map((line) => (
              <li key={line} className="rounded-2xl bg-paper px-4 py-3.5 text-sm font-medium text-pine-deep">
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm leading-6 text-muted">
            Need point-of-sale too? Add Blossom POS for $100/mo on top of any payroll plan. See{" "}
            <Link href="/restaurant-retail-payroll-pos" className="font-semibold text-pine underline">
              Restaurant &amp; Retail Payroll + POS
            </Link>
            .
          </p>
        </section>
              <WalkthroughLeadSection source="https://blossompayroll.com/midland-odessa-payroll" idPrefix="midland-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
