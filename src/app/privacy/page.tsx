import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Privacy Policy</h1>
        <p className="mt-3 text-sm text-muted">Last updated: December 22, 2026</p>
        <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
          <p>
            Blossom Payroll, owned by Gabriel Eduardo Rafael Espinoza, provides scheduling, timekeeping, payroll calculation,
            and onboarding software for employers. This policy describes the data the service collects, how it is protected,
            and how long it is kept.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Data we collect</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Account details such as name, email, password hash, and optional two-factor settings.</li>
            <li>Company, employee, schedule, timesheet, pay rate, and payroll records.</li>
            <li>Form W-4 withholding selections, including filing status, multiple-jobs, dependents, other income, deductions, extra withholding, and exempt status.</li>
            <li>Onboarding records and Form I-9 checklist data, plus any official signed Form I-9 PDF or image the employer or employee uploads.</li>
            <li>Encrypted bank routing and account numbers used to prepare NACHA ACH files for the employer&apos;s bank.</li>
            <li>
              GPS coordinates, accuracy, and geofence result captured only at clock-in and clock-out when the employer has
              geofencing enabled. Location is not collected to view pay stubs, schedules, the handbook, or policies.
            </li>
            <li>Billing status from Stripe. Card numbers are collected by Stripe, not stored in Blossom Payroll.</li>
          </ul>

          <h2 className="font-display text-2xl text-pine-deep">How data is protected</h2>
          <p>
            Bank account details and authenticator secrets are encrypted at rest with AES-256-GCM. Passwords are stored as
            hashes. Payment cards are handled by Stripe. Each company can see only its own records. Official Form I-9 files
            are available only to company owners, managers, and the employee they belong to.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Retention</h2>
          <p>
            When a company leaves the service, payroll and employment records are retained for 90 days so the employer can
            export them. After that 90-day post-termination period, the live workspace data is deleted, subject to any longer
            legal retention obligation that applies to payroll, tax, or Form I-9 records. Employers remain responsible for
            keeping official Form I-9 records for 3 years after the hire date or 1 year after termination, whichever is later.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Contact</h2>
          <p>
            Questions: call <a href="tel:4329945563" className="text-pine underline">432-994-5563</a> or email{" "}
            <a href="mailto:gabeespinoza66@gmail.com" className="text-pine underline">gabeespinoza66@gmail.com</a>. Read the{" "}
            <Link href="/terms" className="text-pine underline">Terms of Service</Link> for license, billing, and employer
            responsibilities.
          </p>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
