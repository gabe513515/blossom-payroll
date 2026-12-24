import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { HiddenFeeBreakdown } from "@/components/HiddenFeeBreakdown";
import { MidlandFounderStory } from "@/components/MidlandFounderStory";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import { TimeInService } from "@/components/TimeInService";
import { PublicFooter } from "@/components/PublicFooter";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "About Blossom Payroll: Founded in 2026 in Midland, Texas",
  description:
    "Blossom Payroll was founded in 2026 in Midland, Texas by Gabriel Espinoza and Timothy Galloway. Flat $49, $99, or $199 monthly payroll built on 2026 tax rules.",
  path: "/about",
});

const TIMELINE = [
  {
    when: "Dec 2025",
    title: "Work begins in Midland, Texas",
    body: "Gabriel Espinoza started building Blossom Payroll in December 2025, with the goal of giving West Texas small businesses flat monthly payroll pricing and a phone line answered by the founders.",
  },
  {
    when: "Dec 2026",
    title: "blossompayroll.com goes live",
    body: "Gabriel Espinoza and Timothy Galloway launched the Blossom Payroll website in Midland.",
  },
  {
    when: "2026",
    title: "Built on 2026 tax rules",
    body: "The payroll math was written for the current year from the start: 2026 federal withholding, the Social Security wage cap, the 0.9% Additional Medicare tax over $200,000, FUTA, and the Texas SUTA estimate.",
  },
  {
    when: "2026",
    title: "Scheduling, time clock, and POS in one account",
    body: "Shift scheduling and the time clock come with every plan. Blossom POS is available as an optional $100 a month add-on for shops that run a register.",
  },
  {
    when: "Today",
    title: "Inviting our first local businesses",
    body: "We are opening the Midland and Odessa Founding Business Program for the first 5 local shops, with free hands-on setup and a first payroll walkthrough.",
  },
];

function chicagoToday(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

export default function AboutPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: "About Blossom Payroll",
          url: absoluteUrl("/about"),
          description:
            "Blossom Payroll was founded in 2026 in Midland, Texas by Gabriel Espinoza and Timothy Galloway.",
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
          <nav aria-label="Site" className="flex flex-wrap items-center gap-2">
            <Link href="/about" aria-current="page" className="inline-flex min-h-11 items-center rounded-full border border-pine bg-white px-4 text-sm font-medium text-pine-deep">
              About
            </Link>
            <Link href="/why-us" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
              Why Us
            </Link>
            <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
              Compare
            </Link>
            <Link href="/calculator" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
              Calculator
            </Link>
            <Link href="/signin" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
              Sign in
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
              Add your company
            </Link>
          </nav>
        </header>

        <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
          <div className="rounded-[2rem] bg-pine-deep p-6 text-white sm:p-10">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">About Blossom Payroll</p>
            <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">Founded in 2026 in Midland, Texas</h1>
            <p className="mt-4 max-w-3xl text-base leading-7 text-white/85 sm:text-lg">
              Blossom Payroll is a young company. We are upfront about that, because starting in 2026 is part of why the product works the way it does. It was built from the ground up on 2026 federal and Texas tax rules, with flat monthly pricing of $49, $99, or $199, scheduling and a time clock built in, optional $100 a month POS, and none of the per-employee fees that older payroll pricing models pile on as you hire.
            </p>
            <p className="mt-4 max-w-3xl text-sm leading-6 text-white/85">
              Questions? Call Gabriel or Timothy at{" "}
              <a href="tel:4329945563" className="whitespace-nowrap font-semibold text-white underline">432-994-5563</a>.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby="about-timeline">
          <h2 id="about-timeline" className="font-display text-3xl text-pine-deep">How we got here</h2>
          <ol className="mt-5 divide-y divide-line rounded-3xl border border-line bg-white">
            {TIMELINE.map((item) => (
              <li key={item.title} className="grid gap-2 p-5 sm:grid-cols-[6rem_1fr] sm:gap-6">
                <p className="text-sm font-semibold text-copper">{item.when}</p>
                <div>
                  <h3 className="font-display text-xl text-pine-deep">{item.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs leading-5 text-muted">
            Blossom Payroll does not move money or file taxes for you automatically today. You upload the bank file or print checks, and you or your CPA file and pay payroll taxes using our reports.
          </p>
        </section>

        <TimeInService initialToday={chicagoToday()} />

        <MidlandFounderStory id="about-midland-founder-story" />

        <HiddenFeeBreakdown id="about-hidden-fee-breakdown" />

        <PublicFooter />
        <MobileStickySalesBar />
      </main>
    </>
  );
}
