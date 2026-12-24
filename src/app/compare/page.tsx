import type { Metadata } from "next";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import Image from "next/image";
import Link from "next/link";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { CompareDesk } from "@/components/CompareDesk";
import { LeadForm } from "@/components/LeadForm";
import { PublicFooter } from "@/components/PublicFooter";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Compare Blossom Payroll Flat Pricing vs Typical Per-Employee Payroll",
  description:
    "Compare Blossom Payroll's flat $49, $99, and $199 monthly plans side by side against illustrative estimates of typical per-employee payroll pricing.",
  path: "/compare",
});

export default function ComparePage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "Compare Blossom Payroll Flat Pricing",
          url: absoluteUrl("/compare"),
          description:
            "Compare Blossom Payroll's flat $49, $99, and $199 monthly plans side by side against illustrative estimates of typical per-employee payroll pricing.",
        }}
      />
      <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Cherry blossom tree logo for Blossom Payroll" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover" priority />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav className="flex flex-wrap items-center gap-2">
<Link href="/why-us" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Why Us
          </Link>
                    <Link href="/calculator" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Calculator
          </Link>
          <Link href="/trust" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Trust &amp; Compliance
          </Link>
          <Link href="/signin" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Add your company
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Side-by-side comparison</p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
          Why spend more when you can pay less with Blossom Payroll?
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-muted">
          Most payroll websites charge a base fee plus a per-employee fee every month, then charge extra for time clocks, shift scheduling, or HR templates. Timothy and I built Blossom Payroll with flat monthly pricing ($49, $99, or $199) so your payroll bill does not punish you for hiring.
        </p>
        <p className="mt-3 text-sm text-muted">
          New companies: call us directly at{" "}
          <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a> and get your first month free.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <CompareDesk />
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">When Blossom Payroll is the right fit</h2>
            <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
              <li>You want one predictable flat price ($49, $99, or $199/mo, or 10x yearly for 2 months free) with no setup fees or long-term contract.</li>
              <li>You want time clock, meals and breaks, weekly shift scheduling, pay stubs, offer letters, handbooks, and operations templates in one place.</li>
              <li>You already have a CPA or file your own payroll taxes using clean CPA wage summaries and NACHA/ACH files.</li>
              <li>You run a cafe, bakery, restaurant, or food shop and want an optional $100/mo POS with Bin Charts built in.</li>
            </ul>
          </article>
          <article className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">Where we stay upfront with you</h2>
            <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
              <li>Blossom Payroll calculates federal, state, Social Security, and Medicare withholding estimates and produces CPA-ready reports, while your business or your CPA files and pays payroll taxes. Automated direct deposit and automated tax filing through Check are not live yet.</li>
              <li>If you need a provider that automatically submits IRS 941/940 filings and debits tax payments for you today, a traditional full-service tax-filing provider may fit that specific requirement better.</li>
              <li>Card payments inside Blossom POS require Stripe setup for your business.</li>
            </ul>
          </article>
        </div>
      </section>

      <CapabilitiesDisclosure id="compare-what-works-today" />

      <section id="walkthrough" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Questions about switching from your current provider?</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          Send us a note below or call{" "}
          <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>. Gabriel or Timothy will walk through your team size and help you get set up the same day, with your first month free for new companies.
        </p>
        <div className="mt-4">
          <LeadForm source="https://blossompayroll.com/compare" idPrefix="compare-lead" />
        </div>
      </section>

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
    </>
  );
}
