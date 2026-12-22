import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
      <h1 className="mt-2 font-display text-4xl text-pine-deep">Terms of Service</h1>
      <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
        <p>These terms cover use of Blossom Payroll Services by employers, managers, employees, and payroll specialists.</p>
        <h2 className="font-display text-2xl text-pine-deep">Employer responsibilities</h2>
        <p>The employer is responsible for wage-and-hour compliance, tax filing, and remittance. Blossom calculates withholding estimates, including federal, state, Social Security, and Medicare amounts. External tax filing stays separate unless a filing integration is connected.</p>
        <h2 className="font-display text-2xl text-pine-deep">Timekeeping and location</h2>
        <p>Employees may be required to share location at clock-in and clock-out. Managers may correct missed punches with a recorded reason. Overnight shifts are supported.</p>
        <h2 className="font-display text-2xl text-pine-deep">Acceptable use</h2>
        <p>Do not attempt to access another company&apos;s records, share credentials, or upload unlawful files. Document uploads are limited to PDF, DOCX, PNG, and JPG.</p>
        <h2 className="font-display text-2xl text-pine-deep">Billing</h2>
        <p>Paid plans are billed on the web through Stripe. Native app stores are not used for B2B subscription checkout.</p>
        <p>
          See the <Link href="/privacy" className="text-pine underline">Privacy Policy</Link> for location, payroll, and banking data practices.
        </p>
      </div>
    </main>
  );
}
