"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPlanPrice, planEmployeeLimitLabel, PLANS } from "@/lib/plans";
import { BusinessSizePricing } from "@/components/BusinessSizePricing";
import { WorkspacePreview } from "@/components/WorkspacePreview";
import { HomeSavingsSlider } from "@/components/HomeSavingsSlider";
import { PricingSavingsCompare } from "@/components/PricingSavingsCompare";
import { HowPaydayWorks, TrustStrip } from "@/components/HowPaydayWorks";
import { HiddenFeeBreakdown } from "@/components/HiddenFeeBreakdown";
import { MidlandFounderStory } from "@/components/MidlandFounderStory";
import { MidlandSupportGuarantee, PayStubAndPortalPreview, TaxAndSecurityTransparency } from "@/components/BuyerProofBlocks";
import { EverythingIncludedPillars } from "@/components/EverythingIncludedPillars";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import { IndustryGrid, SetupHelpBanner, SwitchingSteps } from "@/components/ConversionBlocks";
import { SmallBusinessFaq } from "@/components/SmallBusinessFaq";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { OpsBonusCallout } from "@/components/OpsBonusCallout";
import { PublicFooter } from "@/components/PublicFooter";
import { PricingComparisonChart } from "@/components/PricingComparisonChart";
import { SwitchInTenMinutes } from "@/components/SwitchInTenMinutes";
import { LeadForm } from "@/components/LeadForm";
import { TAGLINE } from "@/lib/savings-calculator";
import { BIN_CHARTS_PROFIT_POINTS, BIN_CHARTS_SUMMARY, BIN_CHARTS_TITLE, planPosTotals } from "@/lib/pos-public";
import { formatPriceForInterval, intervalSuffix, priceForInterval, type BillingInterval } from "@/lib/billing-interval";

function planForTeam(size: number) {
  if (size <= 15) return PLANS[0];
  if (size <= 50) return PLANS[1];
  return PLANS[2];
}

export function LandingPage() {
  const [teamSize, setTeamSize] = useState("12");
  const [currentBill, setCurrentBill] = useState("250");
  const [interval, setInterval] = useState<BillingInterval>("month");
  const annual = interval === "year";
  const size = Math.max(1, Number(teamSize) || 1);
  const bill = Math.max(0, Number(currentBill) || 0);
  const plan = planForTeam(size);
  const blossom = plan.monthlyPrice;
  const monthlySave = Math.max(0, bill - blossom);
  const annualSave = monthlySave * 12;
  const comparison = useMemo(
    () => [
      ["Clear flat pricing", "Yes, $49 / $99 / $199", "Often quoted after a sales call"],
      ["Time tracking and shift tools", "Included", "Often sold as add-ons"],
      ["Same-day self-serve setup", "Yes", "Implementation projects are common"],
      ["Direct human support", "432-994-5563 · gabeespinoza66@gmail.com", "Ticket queues vary"],
      ["Long-term contract", "None", "Often required"],
      ["CPA and NACHA exports", "Instant CSV and ACH files", "Varies by package"],
    ],
    [],
  );

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Cherry blossom tree logo for Blossom Payroll" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover" priority />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap gap-2 sm:gap-x-4 items-center lg:flex-nowrap lg:gap-x-4 xl:gap-x-5 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
<Link href="/why-us" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Why Us
          </Link>
          <Link href="/about" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            About
          </Link>
                    <a href="#pricing" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Plans &amp; pricing
          </a>
          <Link href="/demo" className="inline-flex min-h-11 items-center text-sm font-semibold text-pine-deep hover:underline">
            Live Demo
          </Link>
          <Link href="/compare" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Compare
          </Link>
          <Link href="/calculator" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Payroll calculator
          </Link>
          <Link href="/pos" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            POS add-on
          </Link>
          <Link href="/templates" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Free templates
          </Link>
          <Link href="/employee" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Employee Portal
          </Link>
          <Link href="/signin" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Add your company
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_1.05fr]">
            <div>
              <p className="text-sm font-medium text-[#ffd0e0]">Blossom Payroll · Midland, Texas</p>
              <h1 className="mt-3 max-w-2xl font-display text-4xl leading-[1.1] sm:text-5xl lg:text-[3.4rem]">{TAGLINE}</h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                Flat monthly plans at $49, $99, and $199 for small businesses. Time clock, scheduling, offer letters, and handbooks are included, with no setup fees and no long-term contract.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
                  Add Your Company
                </Link>
                <Link href="/demo" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10">
                  Try Live Demo — No Signup
                </Link>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm leading-6 text-white/85">
                <span>
                  Call for 1 month free:{" "}
                  <a href="tel:4329945563" className="inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-white underline">432-994-5563</a>
                </span>
                <Link href="/why-us" className="inline-flex min-h-11 items-center font-medium text-white underline underline-offset-4">
                  Why small businesses switch to us
                </Link>
              </div>
            </div>
            <div className="min-w-0">
              <PricingComparisonChart />
            </div>
          </div>
        </div>
      </section>

      <WorkspacePreview />

      <HomeSavingsSlider />
      <PricingSavingsCompare id="home-pricing-savings-compare" />

      <HowPaydayWorks />

      <PayStubAndPortalPreview />

      <BusinessSizePricing id="home-pick-your-size" />

      <OpsBonusCallout />

      <section id="calculator" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Compare against your actual current bill</h2>
        <p className="mt-2 text-sm text-muted">Already paying another payroll service? Put in your headcount and what they billed you last month to see the difference.</p>
        <div className="mt-4 grid gap-3 rounded-3xl border border-line bg-white p-5 md:grid-cols-2">
          <label className="text-sm">
            Team size
            <input className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3" value={teamSize} onChange={(event) => setTeamSize(event.target.value)} />
          </label>
          <label className="text-sm">
            Current monthly payroll bill
            <input className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3" value={currentBill} onChange={(event) => setCurrentBill(event.target.value)} />
          </label>
          <p className="text-sm md:col-span-2">
            Matching plan: {plan.name} at {formatPlanPrice(blossom)} / month. Monthly savings ${monthlySave.toFixed(2)}. Annual savings ${annualSave.toFixed(2)}.
          </p>
          <div className="rounded-2xl bg-paper p-4 md:col-span-2">
            <p className="font-display text-xl text-pine-deep">{TAGLINE}</p>
            <p className="mt-1 text-sm leading-6 text-muted">
              Want to see monthly or annual pricing, or add Blossom POS? The full payroll calculator shows the plan that fits your team and compares it with an example of per-employee pricing that you can adjust.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Link href="/calculator" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                Open the payroll calculator
              </Link>
              <Link href="/calculator#paycheck-preview" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm font-medium text-pine-deep">
                Preview a 2026 Texas paycheck
              </Link>
              <a href="#walkthrough" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm font-medium text-pine-deep">
                Ask for a walkthrough
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Blossom Payroll vs. typical payroll providers</h2>
        <p className="mt-3 text-xs text-muted sm:hidden">Swipe the table sideways to see every column.</p>
        <div className="mt-2 overflow-x-auto rounded-3xl border border-line bg-white sm:mt-4">
          <table className="min-w-[720px] w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th className="px-4 py-3">Topic</th>
                <th className="px-4 py-3">Blossom Payroll</th>
                <th className="px-4 py-3">Typical payroll providers</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map((row) => (
                <tr key={row[0]} className="border-b border-line">
                  <td className="px-4 py-3 font-medium">{row[0]}</td>
                  <td className="px-4 py-3">{row[1]}</td>
                  <td className="px-4 py-3 text-muted">{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Plans &amp; pricing</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          Pay monthly, pay every 2 weeks (semimonthly billing, same yearly cost as monthly), or choose annual billing and save 2 months. Starter is $49/mo or $490/yr, Growth is $99/mo or $990/yr, and Scale is $199/mo or $1,990/yr. Cancel anytime from Billing, Manage billing, or by contacting 432-994-5563.
        </p>
        <p className="mt-3 max-w-3xl text-base font-medium text-pine-deep">
          What you see is what you pay. No hidden fees.
        </p>
        <TrustStrip className="mt-3" />
        <div className="mt-4">
          <BillingIntervalToggle value={interval} onChange={setInterval} id="pricing-interval" />
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {PLANS.map((item) => {
            const price = priceForInterval(item.monthlyPrice, interval);
            return (
              <article
                key={item.tier}
                className={
                  "relative rounded-3xl border bg-white p-6 " +
                  (item.tier === "growth" ? "border-pine shadow-md ring-2 ring-pine/20" : "border-line")
                }
              >
                {item.tier === "growth" ? (
                  <p className="absolute -top-3 left-6 rounded-full bg-pine px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                    Most Popular
                  </p>
                ) : null}
                <h3 className="font-display text-2xl text-pine-deep">{item.name}</h3>
                <p className="mt-2 font-display text-4xl text-pine-deep">
                  {formatPlanPrice(price)}
                  <span className="text-base text-muted"> {intervalSuffix(interval)}</span>
                </p>
                <p className="mt-1 text-sm text-muted">
                  {formatPlanPrice(item.monthlyPrice)}/mo, {formatPriceForInterval(item.monthlyPrice, "semimonthly")} every 2 weeks, or {formatPlanPrice(item.annualPrice)}/yr
                </p>
                <p className="mt-3 text-sm font-medium text-pine-deep">{planEmployeeLimitLabel(item)}</p>
                <p className="mt-2 text-sm text-muted">{item.summary}</p>
                <Link href={`/signup?plan=${item.tier}&interval=${interval}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                  Choose {item.name}
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      <section id="pos" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Blossom POS add-on</h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
          Add a register, profit and loss, daily restock, and Food Waste Bin Charts for $100/month or $1,000/year on top of a payroll plan. Cash sales can be recorded in the register. Card payments require Stripe setup. Restaurants, cafes, bakeries, and food trucks can also opt in to Bin Charts & Food Waste Control.
        </p>
        <div className="mt-5 overflow-hidden rounded-[2rem] border border-line bg-white">
          <div className="bg-pine-deep px-6 py-7 text-white sm:px-8">
            <h3 className="font-display text-3xl leading-tight sm:text-4xl">{BIN_CHARTS_TITLE}</h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-white/85 sm:text-base">{BIN_CHARTS_SUMMARY}</p>
          </div>
          <div className="grid gap-3 p-5 md:grid-cols-3">
            {BIN_CHARTS_PROFIT_POINTS.map((point) => (
              <article key={point.title} className="rounded-3xl bg-paper p-4">
                <h4 className="font-medium text-pine-deep">{point.title}</h4>
                <p className="mt-2 text-sm leading-6 text-muted">{point.detail}</p>
              </article>
            ))}
          </div>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {planPosTotals().map((row) => (
            <article key={row.tier} className="rounded-3xl border border-line bg-white p-6">
              <h3 className="font-display text-2xl text-pine-deep">{row.name} + POS</h3>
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
            </article>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/pos#bin-charts" className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
            See Bin Charts
          </Link>
          <Link href="/pos" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep">
            See Blossom POS
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Everything included</h2>
        <EverythingIncludedPillars />
      </section>

      <section id="walkthrough" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Want a quick walkthrough or help switching?</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          If you&apos;re not ready to set things up yourself, tell us a little about your business. Gabriel or Timothy will reach out and walk you through it. Call us directly and get your first month free:{" "}
          <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>.
        </p>
        <div className="mt-4">
          <LeadForm source="https://blossompayroll.com/" idPrefix="home-lead" />
        </div>
      </section>

      <TaxAndSecurityTransparency />

      <HiddenFeeBreakdown id="home-hidden-fee-breakdown" />

      <MidlandFounderStory id="home-midland-founder-story" />

      <MidlandSupportGuarantee />

      <CapabilitiesDisclosure />

      <SwitchInTenMinutes id="home-switch-in-10-minutes" />

      <SwitchingSteps id="home-how-switching-works" />

      <IndustryGrid id="home-built-for-your-business" />

      <SetupHelpBanner />

      <SmallBusinessFaq id="home-small-business-faq" />

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
  );
}
