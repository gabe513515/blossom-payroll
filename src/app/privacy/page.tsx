import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
      <h1 className="mt-2 font-display text-4xl text-pine-deep">Privacy Policy</h1>
      <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
        <p>Blossom Payroll Services provides scheduling, timekeeping, payroll, and HR tools for employers. This policy describes the location, payroll, and banking data the service uses.</p>
        <h2 className="font-display text-2xl text-pine-deep">Location</h2>
        <p>Clock-in and clock-out can require device location so the employer can confirm a punch is inside a worksite perimeter. We store the reported coordinates, GPS accuracy, and whether the punch was inside the geofence. Location is not required to view pay stubs, the employee handbook, schedules, or policies. You can deny location and still use those features.</p>
        <h2 className="font-display text-2xl text-pine-deep">Payroll and employment records</h2>
        <p>We store employee names, contact details, schedules, timesheets, pay rates, tax withholding elections, pay stubs, and related HR records for the employer that hired you. Each company can see only its own records.</p>
        <h2 className="font-display text-2xl text-pine-deep">Banking data</h2>
        <p>Direct deposit routing and account numbers are encrypted at the application level and shown in masked form. Bank files for ACH are generated only for authorized payroll staff.</p>
        <h2 className="font-display text-2xl text-pine-deep">Account security</h2>
        <p>Passwords are stored as hashes. Optional two-factor authentication uses authenticator apps or email codes. Password reset links expire and revoke existing sessions.</p>
        <h2 className="font-display text-2xl text-pine-deep">Retention</h2>
        <p>When a company leaves the service, payroll records are retained for a limited period so the employer can export them, then they are no longer available in the live workspace.</p>
        <p>
          Questions: visit <Link href="/" className="text-pine underline">blossompayroll.com</Link> or read the <Link href="/terms" className="text-pine underline">Terms of Service</Link>.
        </p>
      </div>
    </main>
  );
}
