import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Terms of Service</h1>
        <p className="mt-3 text-sm text-muted">Last updated: December 22, 2026</p>
        <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
          <p>
            These Terms of Service govern use of the Blossom Payroll website, software, and related services by employers,
            managers, employees, and other authorized users. By creating an account or using the service, you agree to these
            terms and the <Link href="/privacy" className="text-pine underline">Privacy Policy</Link>.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Founder ownership and employer license</h2>
          <p>
            The Blossom Payroll website, software, branding, design, and all intellectual property belong exclusively to its
            founder, <strong>Gabriel Eduardo Rafael Espinoza</strong>. Employers and their authorized users receive a limited,
            non-exclusive, revocable license to use Blossom Payroll while the company is subscribed. That license ends when
            the subscription ends or when access is revoked for a violation of these terms. You may not copy, resell, reverse
            engineer, or rebrand the service.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Not tax, legal, or accounting advice</h2>
          <p>
            Blossom Payroll provides payroll calculation, scheduling, timekeeping, and onboarding software tools only. It does
            not provide tax, legal, HR, or accounting advice. Blossom Payroll does not hold, transmit, or remit funds, and it
            does not file tax returns on an employer&apos;s behalf.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Employer sole responsibility</h2>
          <p>The employer remains solely responsible for:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Verifying payroll calculations before paying employees.</li>
            <li>Submitting NACHA ACH files through the employer&apos;s own bank.</li>
            <li>
              Filing and remitting all federal, state, and local payroll taxes, including Forms 941, 940, W-2/W-3, and Texas
              Workforce Commission or other state unemployment filings.
            </li>
            <li>Properly classifying workers as W-2 employees or 1099 contractors.</li>
            <li>Complying with the FLSA and state wage-and-hour laws.</li>
            <li>Maintaining official USCIS Form I-9 records.</li>
          </ul>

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
            JPG files of 10 MB or smaller.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Billing and auto-renewal</h2>
          <p>
            Paid plans are billed monthly on the web through Stripe. There are no hidden setup fees. Monthly subscriptions
            renew automatically each billing cycle until canceled via Billing → Manage billing or by contacting support at
            432-994-5563 or gabeespinoza66@gmail.com. Native app stores are not used for B2B subscription checkout.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Limitation of liability and indemnification</h2>
          <p>
            To the fullest extent permitted by law, Blossom Payroll&apos;s aggregate liability arising out of the service is
            limited to the fees paid by the employer in the 12 months before the claim. Blossom Payroll is not liable for
            indirect, incidental, special, consequential, or punitive damages, including lost profits, tax penalties, or lost
            data, even if advised of the possibility.
          </p>
          <p>
            The employer will indemnify and hold harmless Gabriel Eduardo Rafael Espinoza and Blossom Payroll from claims,
            losses, and expenses arising out of the employer&apos;s payroll, tax, employment, wage-and-hour, worker
            classification, Form I-9, or ACH practices.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Governing law and venue</h2>
          <p>
            These terms are governed by the laws of the State of Texas, without regard to conflict-of-law rules. Exclusive
            venue for disputes is in the state or federal courts located in Midland County, Texas.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Contact</h2>
          <p>
            Questions about these terms: call <a href="tel:4329945563" className="text-pine underline">432-994-5563</a> or
            email <a href="mailto:gabeespinoza66@gmail.com" className="text-pine underline">gabeespinoza66@gmail.com</a>.
          </p>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
