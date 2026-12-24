import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicFooter } from "@/components/PublicFooter";
import { WalkthroughLeadSection } from "@/components/WalkthroughLeadSection";
import { absoluteUrl, pageMetadata, posSoftwareJsonLd } from "@/lib/seo";

const TITLE = "Restaurant & Retail Payroll + POS";
const DESCRIPTION =
  "Combine flat-rate payroll ($49–$199/mo) with the $100/mo Blossom POS add-on for restaurants and retail. Manage shifts, tips, inventory, and pay runs.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/restaurant-retail-payroll-pos",
});

const FEATURES = [
  {
    title: "Flat-rate payroll + $100/mo POS add-on",
    body: "Keep payroll predictable ($49/mo up to 15 staff, $99/mo up to 50, $199/mo unlimited) and add Blossom POS for a flat $100/mo with no per-terminal surcharges.",
  },
  {
    title: "Shifts, time clock & tips in one workflow",
    body: "Schedule front-of-house, kitchen, or sales floor shifts, track clock-ins and breaks, log tips, and roll approved hours straight into payroll preview.",
  },
  {
    title: "Inventory, daily restock & live P&L",
    body: "Ring up sales, monitor item-level margins, track daily restock needs, and keep labor cost aligned with real store revenue.",
  },
  {
    title: "Employee Portal for your whole crew",
    body: "Servers, cooks, cashiers, and leads sign into the Employee Portal (without creating a company) to check schedules, clock in, and open pay stubs and W-2 summaries.",
  },
];

const WORKFLOW_STEPS = [
  { step: "1. Schedule & clock in", detail: "Publish weekly shifts and let staff clock in on-site with break and meal tracking." },
  { step: "2. Ring sales & log tips", detail: "Run counter checkout and keep shift tips and sales records organized in the same workspace." },
  { step: "3. Run payroll & export", detail: "Review approved hours, generate NACHA .ach bank files or printable checks, and view your EFTPS federal deposit summary." },
];

export default function RestaurantRetailPayrollPosPage() {
  const jsonLd = {
    ...posSoftwareJsonLd(),
    url: absoluteUrl("/restaurant-retail-payroll-pos"),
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
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll + POS</p>
              <p className="font-display text-xl text-pine-deep">Restaurants, Cafes &amp; Retail</p>
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/employee" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium text-pine-deep">
              Employee Portal
            </Link>
            <Link href="/pos" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-medium text-pine-deep">
              POS overview
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-semibold text-white">
              Start workspace
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <section className="rounded-[2rem] border border-line bg-white p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Restaurant, Cafe &amp; Retail Workspace</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Payroll + POS in one flat-rate workspace for restaurants and retail shops
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted">
            Stop juggling separate scheduling, time-clock, payroll, and register subscriptions. Pair flat-rate payroll
            ($49–$199/mo) with the $100/mo Blossom POS add-on to run shifts, tips, inventory, NACHA .ach files,
            printable checks, and your Employee Portal from one login.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
              Get started with Payroll + POS
            </Link>
            <Link href="/calculator" className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-paper px-6 text-sm font-semibold text-pine-deep">
              Compare monthly vs. annual
            </Link>
            <a href="tel:4329945563" className="inline-flex min-h-12 items-center justify-center rounded-full border border-copper/40 bg-[#fff7fb] px-6 text-sm font-semibold text-copper">
              Call 432-994-5563
            </a>
          </div>
          <p className="mt-4 text-xs text-muted">
            Save 2 months when you choose annual billing, or call{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">432-994-5563</a> directly to ask
            about earning your first month free.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {FEATURES.map((item) => (
            <article key={item.title} className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">{item.title}</h2>
              <p className="mt-2.5 text-sm leading-6 text-muted">{item.body}</p>
            </article>
          ))}
        </section>

        <section className="mt-8 rounded-[2rem] border border-line bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">How it fits together</p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">From shift clock-in to payday without spreadsheets</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="rounded-2xl bg-paper p-5">
                <p className="font-semibold text-pine-deep">{item.step}</p>
                <p className="mt-2 text-sm leading-6 text-muted">{item.detail}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-sm leading-6 text-muted">
            Operating in West Texas? See our local page for{" "}
            <Link href="/midland-odessa-payroll" className="font-semibold text-pine underline">
              Midland &amp; Odessa Small-Business Payroll
            </Link>
            .
          </p>
        </section>
              <WalkthroughLeadSection source="https://blossompayroll.com/restaurant-retail-payroll-pos" idPrefix="restaurant-lead" />
</main>

      <PublicFooter />
    </div>
  );
}
