import type { Metadata } from "next";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { PublicFooter } from "@/components/PublicFooter";
import { PaycheckPreviewCalculator } from "@/components/PaycheckPreviewCalculator";
import { SavingsCalculator } from "@/components/SavingsCalculator";
import { PricingSavingsCompare } from "@/components/PricingSavingsCompare";
import { CALCULATOR_FAQS } from "@/lib/landing-content";
import { calculatorJsonLd, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Payroll Cost Calculator for Small Businesses",
  description:
    "Calculate which flat-rate Blossom Payroll plan fits your team per month or year, next to illustrative estimates of per-employee payroll pricing.",
  path: "/calculator",
});

export default function CalculatorPage() {
  return (
    <>
      <JsonLd data={calculatorJsonLd()} />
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
                        <Link href="/#pricing" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
              Plans &amp; pricing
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Free payroll calculator</p>
          <h1 className="mt-2 font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Why spend more when you can pay less with Blossom Payroll?
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-7 text-muted">
            Tell us how big your team is. We&apos;ll show you the Blossom plan that fits, what it costs, and how that compares with an example of base-plus-per-person payroll pricing. You can change the example numbers to match your own bill.
          </p>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
          <SavingsCalculator />
          <p className="mt-4 text-sm text-muted">
            Call us directly and get your first month free:{" "}
            <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>.
          </p>
        </section>

        <PricingSavingsCompare id="calculator-pricing-savings-compare" />

        <section id="paycheck-preview" className="mx-auto max-w-6xl scroll-mt-6 px-4 pb-12 sm:px-6" aria-labelledby="paycheck-preview-title">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">No sign-up needed</p>
          <h2 id="paycheck-preview-title" className="mt-2 font-display text-3xl text-pine-deep">
            Live 2027 Texas paycheck and pay stub preview
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            Enter an hourly rate or salary and see gross pay, federal income tax, Social Security, Medicare, take-home pay, and the employer&apos;s tax cost for one paycheck. The preview uses the same 2027 calculations Blossom Payroll runs on real payroll, and updates as you type.
          </p>
          <div className="mt-5">
            <PaycheckPreviewCalculator />
          </div>
        </section>

        <section id="walkthrough" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
          <h2 className="font-display text-3xl text-pine-deep">Want a quick walkthrough or help switching?</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            If you&apos;d rather talk it through before signing up, leave your details and Gabriel or Timothy will get back to you. Call or request a walkthrough to get your first month free.
          </p>
          <div className="mt-4">
            <LeadForm source="https://blossompayroll.com/calculator" idPrefix="calc-lead" />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
          <h2 className="font-display text-3xl text-pine-deep">Calculator questions</h2>
          <div className="mt-4 grid gap-3">
            {CALCULATOR_FAQS.map((item) => (
              <article key={item.q} className="rounded-3xl border border-line bg-white p-5">
                <h3 className="font-medium">{item.q}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{item.a}</p>
              </article>
            ))}
          </div>
        </section>

        <CapabilitiesDisclosure id="calculator-what-works-today" />

        <PublicFooter />
      <MobileStickySalesBar />
      </main>
    </>
  );
}
