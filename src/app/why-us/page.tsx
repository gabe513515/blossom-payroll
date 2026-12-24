import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BusinessSizePricing } from "@/components/BusinessSizePricing";
import { LargeBusinessCallout } from "@/components/LargeBusinessCallout";
import { EverythingIncludedPillars } from "@/components/EverythingIncludedPillars";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import { IndustryGrid, SetupHelpBanner, SwitchingSteps } from "@/components/ConversionBlocks";
import { SmallBusinessFaq } from "@/components/SmallBusinessFaq";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { LeadForm } from "@/components/LeadForm";
import { HiddenFeeBreakdown } from "@/components/HiddenFeeBreakdown";
import { MidlandFounderStory } from "@/components/MidlandFounderStory";
import { PublicFooter } from "@/components/PublicFooter";
import {
  blossomCost,
  blossomPlanForHeadcount,
  COMPETITORS,
  estimateCompetitorCost,
} from "@/lib/compare-data";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Why Us: Blossom Payroll vs Typical Per-Employee Payroll",
  description:
    "Flat $49, $99, or $199/mo payroll with zero per-employee fees. Compare Blossom Payroll with typical per-employee plans and see what is included.",
  path: "/why-us",
});

const TEAM_SIZES = [5, 15, 25, 50];

function usd(amount: number): string {
  return "$" + Math.round(amount).toLocaleString("en-US");
}

const REASONS = [
  {
    title: "Flat monthly pricing, $0 per-employee fees",
    body: "Starter is $49/mo for up to 15 employees, Growth is $99/mo for up to 50, and Scale is $199/mo with unlimited employees. Pay annually for 10x the monthly price and get 2 months free ($490, $990, or $1,990/yr). No setup fees, no long-term contracts, and you can upgrade anytime as your team grows.",
  },
  {
    title: "All-in-one operations included",
    body: "Time clock, scheduling, hiring paperwork, and operations templates come with every plan, so you do not pay extra for separate apps. The full list is just below.",
  },
  {
    title: "Built-in Blossom POS for $100/mo flat",
    body: "Run your register, with Stripe Terminal card readers, and your payroll from one account, built for cafes, bakeries, restaurants, and food trucks. One vendor instead of two, with one bill and one support number.",
  },
  {
    title: "Real 2026 payroll and tax workflow",
    body: "Up-to-date 2026 tax math, a bank-ready direct-deposit file or printable checks, and clear tax deposit summaries and W-2 and 1099-NEC prep, so payday and tax time are easy to follow. The steps are explained further down this page.",
  },
  {
    title: "Real Midland, Texas founder support",
    body: "Call Gabriel or Timothy directly at 432-994-5563. No ticket queues. New companies can call us directly to earn your first month free, and we will walk you through your first payroll run.",
  },
];

export default function WhyUsPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "Why Choose Blossom Payroll",
          url: absoluteUrl("/why-us"),
          description:
            "Flat $49, $99, or $199/mo payroll with zero per-employee fees. Compare Blossom Payroll with typical per-employee plans and see what is included.",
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
          <Link href="/why-us" aria-current="page" className="inline-flex min-h-11 items-center rounded-full border border-pine bg-white px-4 text-sm font-medium text-pine-deep">
            Why Us
          </Link>
          <Link href="/about" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            About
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

      <section className="mx-auto max-w-6xl px-4 pb-4 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] bg-pine-deep text-white">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Why Blossom Payroll</p>
              <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">
                Why spend more when you can pay less with Blossom Payroll?
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                Many payroll providers charge a base fee plus a fee for every employee, every month. Timothy and I built Blossom Payroll in Midland, Texas with flat monthly pricing, the operations tools small teams actually use, and honest answers about what is live today.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
                  Add Your Company
                </Link>
                <Link href="/calculator" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  See your savings
                </Link>
                <Link href="/compare" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  Compare providers
                </Link>
              </div>
              <p className="mt-5 text-sm text-white/85">
                New companies: call us directly at{" "}
                <a href="tel:4329945563" className="whitespace-nowrap font-semibold text-white underline">432-994-5563</a> to earn your first month free.
              </p>
            </div>
            <div className="grid place-items-center">
              <Image src="/blossom-logo.jpg" alt="Cherry blossom tree" width={300} height={300} className="h-40 w-40 rounded-[1.75rem] object-cover sm:h-60 sm:w-60" />
            </div>
          </div>
        </div>
      </section>

      <div className="pt-6">
        <BusinessSizePricing id="why-us-pick-your-size" />
        <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
          <LargeBusinessCallout id="why-us-large-business" />
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6" aria-labelledby="why-us-reasons">
        <h2 id="why-us-reasons" className="font-display text-3xl text-pine-deep">Every reason to choose Blossom Payroll</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {REASONS.map((reason) => (
            <article key={reason.title} className="rounded-3xl border border-line bg-white p-5 sm:p-6">
              <h3 className="font-display text-2xl text-pine-deep">{reason.title}</h3>
              <p className="mt-3 text-sm leading-6 text-muted">{reason.body}</p>
            </article>
          ))}
          <article className="rounded-3xl border border-pine/20 bg-paper p-5 sm:p-6">
            <h3 className="font-display text-2xl text-pine-deep">Run the numbers with your own team</h3>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/calculator" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white">
                Open the payroll calculator
              </Link>
              <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
                See the side-by-side comparison
              </Link>
              <Link href="/pos" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
                Explore Blossom POS
              </Link>
            </div>
          </article>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-10 sm:px-6" aria-labelledby="why-us-included">
        <h2 id="why-us-included" className="font-display text-3xl text-pine-deep">Everything included</h2>
        <EverythingIncludedPillars />
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-10 sm:px-6" aria-labelledby="why-us-savings">
        <div className="min-w-0 rounded-3xl border border-line bg-white p-5 sm:p-6">
          <h2 id="why-us-savings" className="font-display text-2xl text-pine-deep sm:text-3xl">
            Flat pricing vs. per-employee providers
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            Estimated monthly cost by team size. Every figure other than Blossom Payroll is an illustrative estimate based on common industry base-plus-per-employee fee models (for example, about $40 to $50 base plus $6 to $12 per employee per month), not a quote from or price of any specific company.
          </p>
          <p className="mt-3 text-xs text-muted sm:hidden">Swipe the table sideways to see every column.</p>
          <div className="mt-2 max-w-full overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="py-3 pr-4">Pricing model compared</th>
                  {TEAM_SIZES.map((size) => (
                    <th scope="col" key={size} className="py-3 pr-4">{size} employees</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line bg-paper/70 font-medium">
                  <th scope="row" className="py-3 pr-4 text-left text-pine-deep">Blossom Payroll</th>
                  {TEAM_SIZES.map((size) => (
                    <td key={size} className="py-3 pr-4 text-pine-deep">
                      {usd(blossomCost(size, "month"))}/mo
                      <span className="block text-xs font-normal text-muted">{blossomPlanForHeadcount(size).name}</span>
                    </td>
                  ))}
                </tr>
                {COMPETITORS.map((comp) => (
                  <tr key={comp.id} className="border-b border-line align-top">
                    <th scope="row" className="py-3 pr-4 text-left font-medium text-ink">
                      {comp.name}
                      <span className="block text-xs font-normal text-muted">{comp.pricingModel}</span>
                    </th>
                    {TEAM_SIZES.map((size) => {
                      const est = estimateCompetitorCost(comp, size, "month");
                      const diff = est - blossomCost(size, "month");
                      return (
                        <td key={size} className="py-3 pr-4">
                          {usd(est)}/mo
                          <span className="block text-xs text-muted">
                            {diff > 0 ? `Save ${usd(diff)}/mo` : "Similar base price"}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs leading-5 text-muted">
            Comparison figures are illustrative estimates for comparison only; some providers quote custom pricing. Full-service providers that include automated tax filing may cost more for that service.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/calculator" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white">
              Enter your exact current bill
            </Link>
            <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
              Compare every feature
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">How you pay your team today</h2>
            <ol className="mt-3 grid list-decimal gap-2 pl-5 text-sm leading-6 text-muted">
              <li>Run payroll. Blossom calculates gross pay, overtime, 2026 withholding, and net pay, and creates pay stubs.</li>
              <li>Download the NACHA .ach direct-deposit file and upload it to your business bank&apos;s ACH portal, or print 8.5 x 11 inch voucher checks to sign and hand out.</li>
              <li>Use the per-run EFTPS deposit summary for your Form 941 and FUTA deposit amounts, and pay them through your own EFTPS account or with your CPA.</li>
            </ol>
          </article>
          <article className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">Where we stay upfront with you</h2>
            <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
              <li>Blossom Payroll does not debit your bank or move money to employees automatically today. You upload the .ach file or print checks yourself.</li>
              <li>Your business or your CPA files and pays payroll taxes using our reports. Automated direct deposit and automated tax filing through our partner Check are not live yet.</li>
              <li>Card payments inside Blossom POS require Stripe setup for your business.</li>
            </ul>
          </article>
        </div>
      </section>

      <CapabilitiesDisclosure id="why-us-what-works-today" />

      <SwitchingSteps id="why-us-how-switching-works" />

      <IndustryGrid id="why-us-built-for-your-business" />

      <HiddenFeeBreakdown id="why-us-hidden-fee-breakdown" />

      <MidlandFounderStory id="why-us-midland-founder-story" />

      <SetupHelpBanner />

      <SmallBusinessFaq id="why-us-small-business-faq" />

      <section id="walkthrough" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Want to talk it through first?</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          Send us a note below or call{" "}
          <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>. Gabriel or Timothy will walk through your team size and help you get set up, with your first month free for new companies.
        </p>
        <div className="mt-4">
          <LeadForm source="https://blossompayroll.com/why-us" idPrefix="why-us-lead" />
        </div>
      </section>

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
    </>
  );
}
