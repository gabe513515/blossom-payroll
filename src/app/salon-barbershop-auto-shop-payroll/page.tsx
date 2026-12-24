import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import { absoluteUrl, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "Salon, Barbershop & Auto Shop Payroll + POS";
const DESCRIPTION =
  "Flat-rate payroll from $49/mo plus optional $100/mo POS for salons, barbershops & auto shops. Tips, shifts, hourly pay, inventory & zero per-terminal fees.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/salon-barbershop-auto-shop-payroll",
});

const HIGHLIGHTS = [
  {
    title: "Tips, hourly rates & W-2 / 1099 flexibility",
    body: "Track stylists, barbers, technicians, and front-desk staff in one register, with hourly pay, overtime, recorded tips, and both W-2 employees and 1099 booth or bay contractors.",
  },
  {
    title: "Optional $100/mo Blossom POS with zero per-terminal fees",
    body: "Ring up services, retail hair care, or auto parts right from an iPad, tablet, or counter browser with barcode scanning, receipt printing, cash drawer support, and live margin tracking.",
  },
  {
    title: "Schedules, time clock & Employee Portal included",
    body: "Publish weekly shop schedules, collect shift punches, approve PTO requests, and let staff view their schedule, pay stubs, and year-to-date W-2 summary in the Employee Portal.",
  },
  {
    title: "Clean payroll & accounting exports",
    body: "Download bank-ready NACHA .ach files, print voucher checks, review EFTPS tax deposit summaries, and export balanced Accounting Journal Entry CSVs for your bookkeeper.",
  },
];

const WORKFLOW = [
  "Import your whole shop roster in seconds via CSV and set hourly rates, roles, and W-2 or 1099 classifications.",
  "Ring up counter sales and retail inventory on Blossom POS ($100/mo flat add-on) with tips flowing straight into payroll.",
  "Approve weekly or biweekly hours, run payroll in under a minute, and publish digital pay stubs to your team.",
];

export default function SalonBarbershopAutoShopPayrollPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/salon-barbershop-auto-shop-payroll"),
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
              <p className="font-display text-xl text-pine-deep">Salons, Barbershops &amp; Auto Shops</p>
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/pos"
              className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
            >
              Explore Blossom POS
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
            Salons · Barbershops · Auto &amp; Tire Shops
          </p>
          <h1 className="mt-3 font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Flat-rate payroll &amp; optional $100/mo POS for busy local shops.
          </h1>
          <p className="mt-4 text-base leading-7 text-muted sm:text-lg">
            Run payroll from $49/month with no per-employee fees, and optionally add Blossom POS for a flat $100/month
            with zero per-terminal charges. Manage hourly pay, tips, W-2 and 1099 staff, shop schedules, and retail
            inventory in one clean workspace.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white"
            >
              Start payroll from $49/mo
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Shop-floor workflow</p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">Built for the front counter and Friday payroll</h2>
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
              <WalkthroughLeadSection source="https://blossompayroll.com/salon-barbershop-auto-shop-payroll" idPrefix="salon-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
