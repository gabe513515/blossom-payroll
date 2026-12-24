"use client";

import Image from "next/image";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import Link from "next/link";
import { useState } from "react";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import { JsonLd } from "@/components/JsonLd";
import { formatPriceForInterval, intervalSuffix, type BillingInterval } from "@/lib/billing-interval";
import { OpsBonusCallout } from "@/components/OpsBonusCallout";
import { PosBillCalculator } from "@/components/PosBillCalculator";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { PublicFooter } from "@/components/PublicFooter";
import {
  BIN_CHARTS_EYEBROW,
  BIN_CHARTS_PROFIT_POINTS,
  BIN_CHARTS_SUMMARY,
  BIN_CHARTS_TITLE,
  planPosTotals,
  POS_FAQS,
  POS_FEATURES,
  POS_STEPS,
} from "@/lib/pos-public";
import { posJsonLd } from "@/lib/seo";

export function PosPublicPage() {
  const totals = planPosTotals();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const annual = interval === "year";

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <JsonLd data={posJsonLd()} />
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
            <span className="block font-display text-2xl leading-none text-pine-deep">POS</span>
          </span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap gap-2 sm:flex sm:items-center [&>*]:shrink-0">
<Link href="/why-us" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Why Us
          </Link>
                    <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Payroll plans
          </Link>
          <Link href="/templates" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Free templates
          </Link>
          <Link href="/signin" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Create account
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Add-on for Blossom Payroll</p>
              <h1 className="mt-3 font-display text-4xl leading-tight sm:text-6xl">Blossom POS, profit and loss, and daily restock.</h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                A $100/month or $1,000/year register for companies on a Blossom Payroll plan. Cash sales can be recorded in the register.
                Card payments require Stripe setup for that merchant. Food shops can opt in to Bin Charts & Food Waste
                Control to match hourly prep to completed sales and track waste against profit.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
                  Create an account
                </Link>
                <a href="#bin-charts" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  See Bin Charts
                </a>
                <a href="#pricing" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  See plan totals
                </a>
              </div>
            </div>
            <div className="grid place-items-center">
              <Image src="/blossom-logo.jpg" alt="Cherry blossom tree" width={300} height={300} className="h-48 w-48 rounded-[1.75rem] object-cover sm:h-64 sm:w-64" />
            </div>
          </div>
        </div>
      </section>

      <OpsBonusCallout compact />

      <section id="bin-charts" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-white">
          <div className="bg-pine-deep px-6 py-8 text-white sm:px-10">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">{BIN_CHARTS_EYEBROW}</p>
            <h2 className="mt-3 font-display text-3xl leading-tight sm:text-5xl">{BIN_CHARTS_TITLE}</h2>
            <p className="mt-4 max-w-3xl text-base leading-7 text-white/85 sm:text-lg">{BIN_CHARTS_SUMMARY}</p>
          </div>
          <div className="grid gap-4 p-6 sm:p-8 md:grid-cols-3">
            {BIN_CHARTS_PROFIT_POINTS.map((point) => (
              <article key={point.title} className="rounded-3xl bg-paper p-5">
                <h3 className="font-display text-2xl text-pine-deep">{point.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{point.detail}</p>
              </article>
            ))}
          </div>
          <div className="border-t border-line px-6 py-5 sm:px-8">
            <p className="text-sm leading-6 text-muted">
              Bin Charts stays off until a company admin or manager opts in. Cashiers keep the register only. The kitchen
              sheet, prep and waste log, and variance totals use the same completed POS sales and item costs already stored
              in Blossom POS.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">What Blossom POS does</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {POS_FEATURES.map((feature) => (
            <article key={feature.title} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{feature.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Payroll plans plus the POS add-on</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          Blossom POS is $100/mo or $1,000/yr on top of Starter, Growth, or Scale. Annual billing saves 2 months. There is no setup fee for the prices below.
        </p>
        <p className="mt-3 max-w-3xl text-base font-medium text-pine-deep">
          What you see is what you pay. No hidden fees.
        </p>
        <div className="mt-4">
          <BillingIntervalToggle value={interval} onChange={setInterval} id="pos-pricing-interval" />
        </div>
        <p className="mt-4 font-display text-3xl text-pine-deep">
          {annual ? "$1,000" : interval === "semimonthly" ? formatPriceForInterval(100, "semimonthly") : "$100"}
          <span className="text-base text-muted"> {intervalSuffix(interval)} POS add-on</span>
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {totals.map((row) => (
            <article key={row.tier} className="rounded-3xl border border-line bg-white p-6">
              <h3 className="font-display text-2xl text-pine-deep">{row.name}</h3>
              <p className="mt-2 font-display text-4xl text-pine-deep">
                {annual ? row.annualTotalLabel : interval === "semimonthly" ? formatPriceForInterval(row.total, "semimonthly") : row.totalLabel}
                <span className="text-base text-muted"> {intervalSuffix(interval)}</span>
              </p>
              <p className="mt-2 text-sm font-medium text-pine-deep">{row.employeeLimitLabel}</p>
              <p className="mt-3 text-sm text-muted">
                {annual
                  ? `${row.annualPayrollLabel} payroll + $1,000 POS`
                  : interval === "semimonthly"
                    ? `${formatPriceForInterval(row.payroll, "semimonthly")} payroll + ${formatPriceForInterval(row.pos, "semimonthly")} POS`
                    : `${row.payrollLabel} payroll + $100 POS`}
              </p>
              <Link href={`/signup?plan=${row.tier}&interval=${interval}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                Choose {row.name}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section id="calculator" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Compare your current bills</h2>
        <p className="mt-2 text-sm text-muted">
          Enter your current monthly POS bill and payroll bill. The calculator uses only the amounts you type.
        </p>
        <PosBillCalculator />
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Start in three steps</h2>
        <ol className="mt-5 grid gap-3 md:grid-cols-3">
          {POS_STEPS.map((step, index) => (
            <li key={step.title} className="rounded-3xl border border-line bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Step {index + 1}</p>
              <h3 className="mt-2 font-display text-2xl text-pine-deep">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{step.detail}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6">
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
            Create an account to start
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">FAQ</h2>
        <div className="mt-4 grid gap-3">
          {POS_FAQS.map((item) => (
            <article key={item.q} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-medium">{item.q}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{item.a}</p>
            </article>
          ))}
        </div>
      </section>

      <CapabilitiesDisclosure id="pos-what-works-today" />

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
  );
}
