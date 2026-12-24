import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description:
    "Terms of Service for Blossom Payroll and the optional Blossom POS add-on, covering employer licenses, payroll duties, and subscription billing.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Terms of Service</h1>
        <p className="mt-3 text-sm text-muted">Last updated: December 23, 2026 · Version 2026-12-23-v3</p>
        <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
          <p>
            These Terms of Service govern use of the Blossom Payroll website, software, Point of Sale add-on, and related
            services by employers, managers, cashiers, employees, and other authorized users. By creating an account,
            activating a paid plan or add-on, or using the service, you agree to these terms and the{" "}
            <Link href="/privacy" className="text-pine underline">Privacy Policy</Link>.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Founder ownership and employer license</h2>
          <p>
            <strong>Gabriel Eduardo Rafael Espinoza</strong> and <strong>Timothy Galloway</strong> are the co-founders and
            co-owners of Blossom Payroll. The website, software, branding, design, and all intellectual property belong to
            them. Employers and their
            authorized users receive only a limited, revocable, non-exclusive subscription license to use Blossom Payroll
            while the company is paid and in good standing. That license ends when the subscription ends, when the account
            is past due, or when access is revoked for a violation of these terms. You may not copy, resell, reverse
            engineer, or rebrand the service.
          </p>
          <p>
            Blossom Payroll is the business name used by its co-owners. These terms do not represent that Blossom Payroll is a
            registered limited liability company, corporation, bank, or licensed money transmitter.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Self-service software, not a professional firm</h2>
          <p>
            Blossom Payroll is a self-service software platform. It is <strong>not</strong> a CPA firm, law firm, tax
            preparer, Employer of Record (EOR), professional employer organization, payroll agent, bank, or licensed money
            transmitter. Blossom Payroll does not hold customer payroll funds and does not itself transmit or remit wages
            or taxes. Calculations, reports, and reminders are tools. The employer must review them and decide what to
            file, pay, and keep.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Not legal, tax, or accounting advice</h2>
          <p>
            Blossom Payroll provides software calculations, pay stubs, exports, and worksheets. Nothing in the service is
            legal, tax, HR, or accounting advice, and nothing in it is a covered opinion or tax advice under IRS Circular
            230. Employers remain legally responsible for verifying tax rates, federal, state, and local withholdings,
            timely tax deposits, and statutory filings unless and until an authorized embedded payroll and tax-filing
            partner (Check) is connected and active for their account. Employers should consult a qualified CPA, enrolled
            agent, or attorney for advice about their situation.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Automated direct deposit and tax filing through Check</h2>
          <p>
            Blossom Payroll has built an integration with Check, an embedded payroll provider, for automated ACH direct
            deposit and automated federal and state payroll tax filings. <strong>This integration is not live yet.</strong>{" "}
            It can be used only after Check approves Blossom Payroll for production and the employer&apos;s company
            completes Check onboarding, including business verification (KYB), EIN verification, bank account verification,
            and the employer&apos;s authorization for NACHA ACH debits and tax filing. Until the Payroll page shows that the
            employer&apos;s company is connected and approved in Check production, the employer pays employees and files and
            pays payroll taxes itself or through its CPA, using Blossom reports, worksheets, and bank ACH files.
          </p>
          <p>
            When Check is active for an employer&apos;s account, Check processes the ACH debits, direct deposits, and tax
            filings and payments under Check&apos;s own terms and agreements with that employer. The employer remains
            responsible for the accuracy of the information it provides, for funding payroll, and for any obligation that
            Check&apos;s terms leave with the employer.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Payroll liability and compliance allocation</h2>
          <p>Each subscribing employer is solely responsible for:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Worker classification, including whether a worker is a W-2 employee or a 1099 contractor.</li>
            <li>
              Federal FLSA and state and local minimum wage, overtime, meal and rest break, and sick-leave compliance.
            </li>
            <li>
              Physical inspection and retention of official USCIS Form I-9 identity and work-authorization documents, and
              state new-hire reporting.
            </li>
            <li>
              Final paycheck timing. For example, under the Texas Payday Law an employee who is discharged must be paid in
              full within 6 calendar days of discharge, while an employee who quits is paid by the next regular payday.
              Other states set different deadlines.
            </li>
            <li>Accuracy of employee Form W-4 elections and wage rates entered into the software.</li>
            <li>
              Filing and remitting all federal, state, and local payroll taxes, including Forms 941, 940, W-2, and W-3,
              and state unemployment and withholding filings.
            </li>
            <li>Timely disbursement of employee wages, including submitting NACHA ACH files through the employer&apos;s own bank, unless Check
              direct deposit is connected and active for the employer&apos;s account.</li>
            <li>Verifying payroll calculations before paying employees.</li>
          </ul>
          <p>
            Blossom Payroll is not liable for misclassification, unpaid wages, missed tax deposits, tax penalties, I-9
            fines, or wage-and-hour claims arising from the employer&apos;s decisions or records.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">ACH, NACHA, and money movement</h2>
          <p>
            Blossom Payroll is not a bank, money services business, or money transmitter, and it does not hold, pool, or
            custody customer payroll funds. Blossom Payroll can generate a standard NACHA ACH file that the employer
            downloads and submits through the employer&apos;s own bank, which processes it under the employer&apos;s
            agreement with that bank and the NACHA Operating Rules. Any future automated ACH direct deposit or tax payment
            is processed by Check, not by Blossom Payroll, and only after the verification and authorization described
            above.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Blossom POS merchant of record addendum</h2>
          <p>
            If a business activates Blossom POS, Profit &amp; Loss &amp; Daily Restock, these POS terms also apply. Each
            business using Blossom POS is the sole <strong>Merchant of Record</strong> for every customer transaction.
            Blossom Payroll provides software only. It is not the seller of the merchant&apos;s goods or services and is
            not the merchant of record.
          </p>
          <p>
            Card processing, identity verification (KYC), and payouts are provided directly by Stripe under Stripe&apos;s
            Connected Account Agreement. Blossom POS uses Direct Charges on the merchant&apos;s connected account, the
            Express Dashboard, Stripe-managed pricing, and Stripe-managed negative balance liability. Funds from card
            sales go to the merchant&apos;s Stripe account. Blossom Payroll does not add its own card processing fees and
            does not hold merchant card proceeds.
          </p>
          <p>Each merchant is solely responsible for:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Customer refunds, chargebacks, and disputes.</li>
            <li>Local and state sales tax rates, collection, and remittance.</li>
            <li>Inventory accuracy, product safety, and fulfillment.</li>
            <li>Compliance with Stripe&apos;s Restricted Businesses rules and the Connected Account Agreement.</li>
            <li>Cash handling, receipts, and any customer notices required by law.</li>
          </ul>
          <p>
            Cash sales can be recorded in Blossom POS before Stripe Connect is linked. Card sales require a completed
            Stripe Connect onboarding for that merchant. Activating POS requires accepting this addendum.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Timekeeping and location</h2>
          <p>
            When geofencing is enabled, employees may be asked to share GPS coordinates at clock-in and clock-out so the
            employer can confirm a punch is at the worksite. Managers may correct missed punches with a recorded reason.
            Overnight shifts are supported.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Acceptable use</h2>
          <p>
            Do not attempt to access another company&apos;s records, share credentials, or upload unlawful files. Company
            document uploads are limited to PDF, DOCX, PNG, and JPG. Official Form I-9 uploads are limited to PDF, PNG, and
            JPG files of 10 MB or smaller. Do not use Blossom POS for restricted, illegal, or Stripe-prohibited businesses.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Billing, auto-renewal, and cancellation</h2>
          <p>
            Paid payroll plans and the Blossom POS add-on ($100/month or $1,000/year) are billed monthly or annually on the web through Stripe. There
            are no hidden setup fees. Subscriptions renew automatically each billing cycle until canceled via
            Billing → Manage billing or by contacting support at 432-994-5563 or gabeespinoza66@gmail.com. Cancel before
            the next renewal date to avoid the next month&apos;s charge. Access continues through the paid period unless
            access is revoked for a terms violation. Native app stores are not used for B2B subscription checkout.
            Complimentary accounts may use paid features without a card charge while that exemption remains in place.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Warranty disclaimer</h2>
          <p>
            THE SERVICE IS PROVIDED <strong>&quot;AS IS&quot;</strong> AND <strong>&quot;AS AVAILABLE.&quot;</strong> TO THE
            FULLEST EXTENT PERMITTED BY LAW, BLOSSOM PAYROLL AND GABRIEL EDUARDO RAFAEL ESPINOZA DISCLAIM ALL WARRANTIES,
            WHETHER EXPRESS, IMPLIED, OR STATUTORY, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE,
            AND NON-INFRINGEMENT. THE SERVICE MAY BE INTERRUPTED, AND CALCULATIONS, TAX FIGURES, INVENTORY COUNTS, AND
            REPORTS MAY CONTAIN ERRORS. THE EMPLOYER MUST VERIFY RESULTS BEFORE RELYING ON THEM.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Limitation of liability</h2>
          <p>
            To the fullest extent permitted by law, Blossom Payroll&apos;s and Gabriel Eduardo Rafael Espinoza&apos;s
            aggregate liability arising out of the service is limited to the fees paid by the employer in the{" "}
            <strong>3 months</strong> before the claim. Blossom Payroll is not liable for indirect, incidental, special,
            consequential, or punitive damages, including lost profits, tax penalties, lost data, chargebacks, or business
            interruption, even if advised of the possibility.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Indemnification</h2>
          <p>
            The employer and, if POS is used, the merchant will indemnify and hold harmless Gabriel Eduardo Rafael
            Espinoza and Blossom Payroll from claims, losses, and expenses arising out of the employer&apos;s payroll, tax,
            employment, wage-and-hour, worker classification, Form I-9, ACH, sales-tax, refund, chargeback, inventory,
            product, or customer practices, or from a breach of these terms.
          </p>
          <p>
            Each party will indemnify the other against third-party claims to the extent caused by the indemnifying
            party&apos;s own unlawful conduct or material breach of these terms. This mutual obligation does not reduce the
            employer&apos;s or merchant&apos;s sole responsibility for payroll, tax, employment, and POS merchant duties
            described above.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Force majeure</h2>
          <p>
            Blossom Payroll is not liable for delay or failure caused by events beyond its reasonable control, including
            internet or power outages, Stripe or bank downtime, labor disputes, natural disasters, war, terrorism, epidemic,
            government action, or failures of third-party services.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Governing law and venue</h2>
          <p>
            These terms are governed by the laws of the State of Texas, without regard to conflict-of-law rules. Exclusive
            venue for disputes is in the state or federal courts located in Midland County, Texas.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Contact</h2>
          <p>
            Questions about these terms: call <a href="tel:4329945563" className="whitespace-nowrap text-pine underline">432-994-5563</a> or
            email <a href="mailto:gabeespinoza66@gmail.com" className="text-pine underline">gabeespinoza66@gmail.com</a>.
          </p>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
