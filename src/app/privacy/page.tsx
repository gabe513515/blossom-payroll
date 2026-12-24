import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How Blossom Payroll collects, protects, and retains employer, payroll, location, billing, and optional POS records. Card numbers are handled by Stripe.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Privacy Policy</h1>
        <p className="mt-3 text-sm text-muted">Last updated: December 23, 2026 · Version 2026-12-23-v3</p>
        <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
          <p>
            Blossom Payroll, owned by Gabriel Eduardo Rafael Espinoza, provides scheduling, timekeeping, payroll calculation,
            onboarding, and optional Point of Sale software for employers. This policy describes the data the service
            collects, how it is protected, and how long it is kept.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Data we collect</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Account details such as name, email, password hash, and optional two-factor settings.</li>
            <li>Company, employee, schedule, timesheet, pay rate, and payroll records.</li>
            <li>Form W-4 withholding selections, including filing status, multiple-jobs, dependents, other income, deductions, extra withholding, and exempt status.</li>
            <li>Onboarding records and Form I-9 checklist data, including the last 4 digits of the Social Security number recorded for year-end wage summaries, plus any official signed Form I-9 PDF or image the employer or employee uploads. An uploaded official Form I-9 may contain the employee&apos;s full Social Security number and identity document details.</li>
            <li>Encrypted bank routing and account numbers used to prepare NACHA ACH files for the employer&apos;s bank.</li>
            <li>
              GPS coordinates, accuracy, and geofence result captured only at clock-in and clock-out when the employer has
              geofencing enabled. Location is not collected to view pay stubs, schedules, the handbook, or policies.
            </li>
            <li>Billing status from Stripe. Card numbers are collected by Stripe, not stored in Blossom Payroll.</li>
            <li>
              POS catalog, inventory, restock, receipt, and sales records, including item names, quantities, prices, tax,
              tips, payment method (card or cash), receipt numbers, optional customer email for receipts, and Stripe
              payment identifiers.
            </li>
          </ul>

          <h2 className="font-display text-2xl text-pine-deep">Service providers</h2>
          <p>
            We use service providers to run Blossom Payroll, such as our hosting provider, Stripe for subscriptions and POS
            card payments, and email delivery providers. We do not sell personal information. If an employer chooses to set
            up direct deposit and tax filing with Check, our embedded payroll partner, Blossom Payroll sends Check the
            company name, EIN, pay schedule, worksite address, and each active W-2 employee&apos;s name, email, and hire
            date so Check can create the employer&apos;s payroll account. Bank account, tax registration, and identity
            details collected during Check onboarding are entered directly with Check and handled under Check&apos;s own
            privacy terms. We may also disclose information when required by law.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">POS payments and card data</h2>
          <p>
            Blossom Payroll <strong>never stores raw credit card numbers, CVVs, or full PANs</strong>. Stripe handles all
            PCI-DSS card data. When a merchant takes a card payment in Blossom POS, the customer pays on Stripe Checkout
            through the merchant&apos;s own Stripe connected account. Blossom Payroll may store a Stripe PaymentIntent or
            Checkout Session identifier, payment status, and receipt totals so the merchant can see sales, refunds, and
            profit-and-loss reports. Cash sales store the same receipt totals without any card data.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">How data is protected</h2>
          <p>
            The website is served over HTTPS, so data is encrypted in transit with TLS. Bank account details and
            authenticator secrets are encrypted at rest with AES-256-GCM. Passwords are stored as
            hashes. Payment cards are handled by Stripe. Each company can see only its own records. Official Form I-9 files
            are available only to company owners, managers, and the employee they belong to. POS profit-and-loss and
            inventory settings are limited to company admins, managers, and payroll specialists, plus cashiers the company
            authorizes to ring sales. Blossom Payroll does not currently hold third-party security certifications such as
            SOC 2, ISO 27001, or PCI-DSS, and we do not claim any certification we have not completed. No online service can
            guarantee absolute security.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Retention</h2>
          <p>
            When a company leaves the service, payroll, employment, and POS records are retained for 90 days so the
            employer can export them. After that 90-day post-termination period, the live workspace data is deleted,
            subject to any longer legal retention obligation that applies to payroll, tax, Form I-9, or sales records.
            Employers remain responsible for keeping official Form I-9 records for 3 years after the hire date or 1 year
            after termination, whichever is later, and for keeping their own sales-tax and merchant records.
          </p>
          <p>
            IRS rules (26 CFR § 31.6001-1) generally require employers to keep employment tax records for at least 4 years
            after the tax is due or paid, whichever is later. Because Blossom Payroll deletes live workspace data after the
            90-day post-termination export window, employers should export and keep their own payroll, pay stub, and tax
            records for at least that long, and for any longer period their state requires.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Contact</h2>
          <p>
            Questions: call <a href="tel:4329945563" className="whitespace-nowrap text-pine underline">432-994-5563</a> or email{" "}
            <a href="mailto:gabeespinoza66@gmail.com" className="text-pine underline">gabeespinoza66@gmail.com</a>. Read the{" "}
            <Link href="/terms" className="text-pine underline">Terms of Service</Link> for license, billing, payroll
            allocation, and POS merchant responsibilities.
          </p>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
