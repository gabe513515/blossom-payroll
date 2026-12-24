import type { Metadata } from "next";
import { MobileStickySalesBar } from "@/components/MobileStickySalesBar";
import Image from "next/image";
import Link from "next/link";
import { CapabilitiesDisclosure } from "@/components/CapabilitiesDisclosure";
import { PublicFooter } from "@/components/PublicFooter";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Trust, Security & Payroll Compliance",
  description:
    "How Blossom Payroll protects employee records, bank details, and payroll runs, plus an honest breakdown of what Blossom handles and what your business or CPA handles.",
  path: "/trust",
});

export default function TrustPage() {
  return (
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

      <section className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Trust &amp; Compliance</p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
          How Blossom Payroll protects your payroll data and stays honest about compliance
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-muted">
          Payroll involves real people&apos;s paychecks and bank details. Here is exactly what Blossom Payroll does today to protect your company&apos;s records, where our safeguards sit, and what stays with your business or your CPA.
        </p>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-12 sm:px-6 md:grid-cols-2">
        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Account &amp; data protection</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Encrypted storage for direct-deposit bank details, contractor W-9 tax IDs, and two-factor authenticator secrets, with masked last-4 display in the app.</li>
            <li>Stripe-hosted subscription billing: Blossom Payroll never stores raw credit card numbers on its servers.</li>
            <li>One-click full CSV and ZIP exports (including the CPA Export Bundle ZIP) whenever you want your records, including if you ever leave.</li>
            <li>Optional two-factor authentication (authenticator app, email verification codes, and backup recovery codes) with a company-level setting to require 2FA for payroll.</li>
            <li>Signed, HTTP-only session cookies, CSRF origin checks on write routes, and immediate session revocation when an employee is terminated or deactivated.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Role separation &amp; audit trail</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Strict role-based access: company admins manage payroll, pay rates, terminations, and bank details; floor managers handle schedules and timesheets without seeing pay rates or bank accounts; employees see only their own clock, schedule, and pay stubs.</li>
            <li>Built-in audit log tracking pay runs, pay rate changes, employee terminations and rehires, punch overrides, and payroll settings changes.</li>
            <li>Terminated employees are blocked from clocking in or taking new shifts, while their historical pay stubs, year-end wage records, and audit entries are preserved and never hard-deleted.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Payroll calculations, pay stubs &amp; exports</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Configurable weekly and daily overtime rules (protected against sub-1.5x multipliers or down-rounding), tips, W-4 elections, and 401(k) contributions.</li>
            <li>Printable pay stubs for employers and employees, CPA payroll CSV exports, year-end wage and tax summaries, W-2 readiness checklists, and standard NACHA/ACH files for direct deposit through your bank.</li>
            <li>Employee onboarding captures W-4 elections, direct deposit, and I-9 Section 1/Section 2 verification checklists with official I-9 document uploads.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Clear boundary on tax filing &amp; certifications</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Blossom Payroll calculates federal, state, Social Security (6.2%), and Medicare (1.45%) withholding estimates. Automated ACH direct deposit and automated IRS and state tax filing through our embedded payroll partner, Check, are not live yet. Until your Payroll page shows your company connected and approved in Check production, your business or its CPA pays your team and files and pays payroll taxes using your Blossom reports and bank ACH files.</li>
            <li>Blossom Payroll does not currently hold SOC 2, ISO 27001, or PCI-DSS certifications, and we do not claim third-party certifications we do not hold. As Blossom Payroll grows, we publish only the safeguards and certifications we have actually completed.</li>
            <li>Questions about how Blossom fits your business? Call Gabriel or Timothy directly at{" "}
              <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>.
            </li>
          </ul>
        </article>
      </section>

      <CapabilitiesDisclosure id="trust-what-works-today" />

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-12 sm:px-6 md:grid-cols-2">
        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Not legal, tax, or accounting advice</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Blossom Payroll is software. Its calculations, worksheets, and reminders are not legal, tax, or accounting advice, and it is not a CPA firm, law firm, or tax preparer.</li>
            <li>Employers remain responsible for verifying tax rates, state and local withholdings, timely tax deposits, and required filings unless and until Check is connected and active for their account.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Employer responsibilities</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Blossom Payroll is not an employer of record. Employers stay responsible for worker classification (W-2 employee vs. 1099-NEC contractor), minimum wage and overtime under the FLSA, and meal and rest breaks.</li>
            <li>Final paycheck timing is the employer&apos;s duty. For example, the Texas Payday Law requires final pay within 6 calendar days when an employee is discharged, and by the next regular payday when an employee resigns.</li>
            <li>Employers complete and keep Form I-9 records and file state new-hire reports.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Money movement, ACH, and NACHA</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Blossom Payroll is not a bank or money transmitter and does not hold customer payroll funds.</li>
            <li>Today, Blossom builds a standard NACHA/ACH file that you download and submit through your own bank.</li>
            <li>Any future automated ACH direct deposit and tax payments are processed by Check, subject to business (KYB), EIN, and bank verification and your NACHA debit authorization.</li>
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Privacy, Social Security numbers &amp; recordkeeping</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>The site is served over HTTPS (TLS). Bank account details and authenticator secrets are encrypted at rest, and passwords are stored as hashes.</li>
            <li>Onboarding records the last 4 digits of a Social Security number for year-end summaries. Uploaded official Form I-9 files may contain full numbers and are limited to company owners, managers, and the employee they belong to.</li>
            <li>IRS rules (26 CFR § 31.6001-1) generally require employers to keep employment tax records for at least 4 years. Export your records before leaving, because live workspace data is deleted after the 90-day export window.</li>
            <li>
              Read the <Link href="/privacy" className="font-medium text-pine-deep underline">Privacy Policy</Link> and{" "}
              <Link href="/terms" className="font-medium text-pine-deep underline">Terms of Service</Link> for full details.
            </li>
          </ul>
        </article>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-2xl text-pine-deep">Why spend more when you can pay less with Blossom Payroll?</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Flat $49, $99, or $199 monthly plans with no setup fees and no long-term contracts. Call 432-994-5563 as a new company to get your first month free.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white">
              Add your company
            </Link>
            <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
              Compare against other payroll providers
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
      <MobileStickySalesBar />
    </main>
  );
}
