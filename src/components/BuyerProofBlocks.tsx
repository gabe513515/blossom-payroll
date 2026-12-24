import Link from "next/link";

const TAX_ENGINE_ROWS = [
  {
    item: "2026 Federal Income Tax",
    detail: "Calculated from each employee's W-4 filing status, dependents, and pay frequency (weekly, biweekly, semimonthly, or monthly).",
  },
  {
    item: "Social Security (6.2%)",
    detail: "Withheld on both employee and employer sides up to the 2026 annual wage cap, then stopped automatically for the rest of the year.",
  },
  {
    item: "Medicare (1.45% + 0.9%)",
    detail: "Standard 1.45% Medicare plus the 0.9% Additional Medicare withholding once an employee passes $200,000 in year-to-date wages.",
  },
  {
    item: "FUTA (Federal Unemployment)",
    detail: "Employer-side federal unemployment estimate tracked per run on the $7,000 per-employee wage base.",
  },
  {
    item: "Texas State Income Tax ($0)",
    detail: "Set to $0 automatically for Texas teams, with state withholding support when you have staff in other states.",
  },
  {
    item: "Texas SUTA / TWC Estimate",
    detail: "Employer-side Texas Workforce Commission unemployment estimate using your company's assigned SUTA rate and $9,000 wage base.",
  },
  {
    item: "EFTPS Deposit Reminders",
    detail: "Per-run Form 941 and FUTA deposit summary plus email reminders ahead of payday and tax deposit dates.",
  },
];

const SECURITY_ITEMS = [
  {
    title: "HTTPS/TLS in transit, encrypted at rest",
    body: "All traffic to blossompayroll.com runs over HTTPS. Direct-deposit bank numbers, contractor W-9 tax IDs, and 2FA secrets are encrypted before storage and masked to the last four digits on screen.",
  },
  {
    title: "Stripe-hosted billing",
    body: "Subscription payments run through Stripe Checkout and Stripe Billing. Blossom Payroll never stores raw credit card numbers on its servers.",
  },
  {
    title: "Role-based access and 2FA",
    body: "Owners control payroll, pay rates, and bank details. Floor managers handle schedules and timesheets without seeing pay rates. Employees only see their own pay stubs and shifts. Owners can require 2FA before running payroll.",
  },
  {
    title: "Audit log on every change",
    body: "Finalized pay runs, pay-rate edits, punch overrides, terminations, and payroll settings changes are logged with timestamps and who made them.",
  },
  {
    title: "Full CSV and ZIP export anytime",
    body: "You own your company records. Download employee rosters, pay runs, journal entries, W-2/1099-NEC worksheets, or the one-click CPA Export Bundle ZIP whenever you want, including if you ever leave.",
  },
];

export function PayStubAndPortalPreview({ id = "paystub-and-portal" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="max-w-3xl">
        <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
          What your employees get on payday
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Clean pay stubs your crew can read in ten seconds, plus a phone portal for schedules, clock-ins, and W-2s so nobody has to text you on Friday afternoon.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_0.85fr] lg:items-start">
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-5 py-3.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-copper">
                Sample pay stub (illustrative data)
              </p>
              <p className="mt-0.5 font-display text-xl text-pine-deep">Permian Roast Coffee Co.</p>
            </div>
            <div className="text-left text-xs text-muted sm:text-right">
              <p className="font-semibold text-pine-deep">Pay Date: Dec 18, 2026</p>
              <p>Pay Period: Dec 1 to Dec 14, 2026</p>
            </div>
          </div>

          <div className="grid gap-3 border-b border-line px-5 py-3.5 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted">Employee</p>
              <p className="font-semibold text-pine-deep">Elena Morales</p>
              <p className="text-xs text-muted">Shift Lead · Hourly W-2</p>
            </div>
            <div>
              <p className="text-xs text-muted">Filing Status</p>
              <p className="font-medium text-pine-deep">Single (2026 W-4)</p>
              <p className="text-xs text-muted">Direct Deposit ·••4821</p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-muted">Net Pay (This Period)</p>
              <p className="font-display text-2xl text-pine-deep">$1,533.63</p>
              <p className="text-xs text-muted">YTD Net: $38,340.75</p>
            </div>
          </div>

          <div className="overflow-x-auto px-5 py-4">
            <table className="w-full min-w-[440px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="pb-2 font-medium">Earnings</th>
                  <th className="pb-2 text-right font-medium">Hours</th>
                  <th className="pb-2 text-right font-medium">Rate</th>
                  <th className="pb-2 text-right font-medium">Current</th>
                  <th className="pb-2 text-right font-medium">YTD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                <tr>
                  <td className="py-2 font-medium text-pine-deep">Regular Pay</td>
                  <td className="py-2 text-right tabular-nums text-muted">80.00</td>
                  <td className="py-2 text-right tabular-nums text-muted">$22.00</td>
                  <td className="py-2 text-right tabular-nums font-medium text-pine-deep">$1,760.00</td>
                  <td className="py-2 text-right tabular-nums text-muted">$44,000.00</td>
                </tr>
                <tr>
                  <td className="py-2 font-medium text-pine-deep">Overtime (1.5x)</td>
                  <td className="py-2 text-right tabular-nums text-muted">3.50</td>
                  <td className="py-2 text-right tabular-nums text-muted">$33.00</td>
                  <td className="py-2 text-right tabular-nums font-medium text-pine-deep">$115.50</td>
                  <td className="py-2 text-right tabular-nums text-muted">$2,887.50</td>
                </tr>
                <tr className="bg-paper/70 font-semibold text-pine-deep">
                  <td className="py-2 pl-2" colSpan={3}>Gross Pay</td>
                  <td className="py-2 text-right tabular-nums">$1,875.50</td>
                  <td className="py-2 pr-2 text-right tabular-nums">$46,887.50</td>
                </tr>
              </tbody>
            </table>

            <table className="mt-4 w-full min-w-[440px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="pb-2 font-medium">Taxes Withheld</th>
                  <th className="pb-2 text-right font-medium">Current</th>
                  <th className="pb-2 text-right font-medium">YTD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                <tr>
                  <td className="py-2 text-pine-deep">Federal Income Tax</td>
                  <td className="py-2 text-right tabular-nums text-muted">$198.40</td>
                  <td className="py-2 text-right tabular-nums text-muted">$4,960.00</td>
                </tr>
                <tr>
                  <td className="py-2 text-pine-deep">Social Security (6.2%)</td>
                  <td className="py-2 text-right tabular-nums text-muted">$116.28</td>
                  <td className="py-2 text-right tabular-nums text-muted">$2,907.03</td>
                </tr>
                <tr>
                  <td className="py-2 text-pine-deep">Medicare (1.45%)</td>
                  <td className="py-2 text-right tabular-nums text-muted">$27.19</td>
                  <td className="py-2 text-right tabular-nums text-muted">$679.72</td>
                </tr>
                <tr className="border-t border-line font-semibold text-pine-deep">
                  <td className="py-2">Total Taxes Withheld</td>
                  <td className="py-2 text-right tabular-nums">$341.87</td>
                  <td className="py-2 text-right tabular-nums">$8,546.75</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="border-t border-line bg-paper px-5 py-3 text-xs text-muted">
            Every finalized pay run generates a printable PDF pay stub like this for both the employer and the employee.
          </div>
        </div>

        <div className="mx-auto w-full max-w-sm rounded-[2rem] border-2 border-pine-deep/20 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-copper">Employee Portal · Mobile</p>
              <p className="font-display text-lg text-pine-deep">Hi, Elena</p>
            </div>
            <span className="rounded-lg bg-paper px-2.5 py-1 text-xs font-medium text-pine-deep">
              Clocked in 8:02 AM
            </span>
          </div>

          <div className="mt-3 grid gap-2.5 text-sm">
            <div className="rounded-xl border border-line bg-paper p-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-pine-deep">Upcoming Shifts</p>
                <span className="text-xs text-muted">This week</span>
              </div>
              <p className="mt-1 text-xs text-muted">Thu Dec 24 · 8:00 AM to 4:00 PM (Main Counter)</p>
              <p className="text-xs text-muted">Sat Dec 26 · 7:30 AM to 3:30 PM (Opening Lead)</p>
            </div>

            <div className="rounded-xl border border-line p-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-pine-deep">Time Clock</p>
                <span className="text-xs font-medium text-pine">32.5 hrs logged</span>
              </div>
              <p className="mt-1 text-xs text-muted">Clock in, log meal breaks, and check approved timesheets from any phone.</p>
            </div>

            <div className="rounded-xl border border-line p-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-pine-deep">Pay Stubs</p>
                <span className="text-xs font-semibold text-pine-deep">$1,533.63</span>
              </div>
              <p className="mt-1 text-xs text-muted">Dec 18, 2026 pay stub ready to view or save as PDF.</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-line p-3">
                <p className="font-semibold text-pine-deep">W-2s</p>
                <p className="mt-1 text-xs text-muted">2026 YTD totals &amp; W-2 summary.</p>
              </div>
              <div className="rounded-xl border border-line p-3">
                <p className="font-semibold text-pine-deep">My Job Info</p>
                <p className="mt-1 text-xs text-muted">Pay rate, W-4, and direct deposit.</p>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-line pt-3">
            <Link
              href="/employee"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-line bg-paper px-4 text-sm font-semibold text-pine-deep hover:border-pine"
            >
              See the Employee Portal
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function TaxAndSecurityTransparency({ id = "tax-and-security" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-6">
          <h2 id={id + "-title"} className="font-display text-2xl text-pine-deep sm:text-3xl">
            2026 tax math, shown in plain English
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Here is what Blossom calculates on every pay run out of the box.
          </p>
          <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
            {TAX_ENGINE_ROWS.map((row) => (
              <div key={row.item} className="py-3">
                <dt className="font-semibold text-pine-deep">{row.item}</dt>
                <dd className="mt-1 leading-6 text-muted">{row.detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 border-t border-line pt-4 text-xs leading-5 text-muted">
            Honest note on filing: Blossom calculates withholdings and exports filing-ready packets (NACHA .ach, EFTPS deposit summaries, 941/940/W-2/1099-NEC worksheets, and a CPA Export Bundle ZIP). Until automated e-filing is enabled, you or your CPA verify and submit your own bank ACH and tax deposits.
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-white p-6">
          <h2 className="font-display text-2xl text-pine-deep sm:text-3xl">
            Security and data ownership
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Payroll holds sensitive employee and bank records. Here is how we handle them and how you keep control of your data.
          </p>
          <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
            {SECURITY_ITEMS.map((item) => (
              <div key={item.title} className="py-3">
                <dt className="font-semibold text-pine-deep">{item.title}</dt>
                <dd className="mt-1 leading-6 text-muted">{item.body}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-4 border-t border-line pt-4 text-sm">
            <Link href="/trust" className="font-semibold text-pine underline">
              Read Trust &amp; Compliance
            </Link>
            <Link href="/status" className="font-semibold text-pine underline">
              Check system status
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function MidlandSupportGuarantee({ id = "midland-support" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="rounded-2xl border-l-4 border-pine bg-white p-6 shadow-sm sm:p-8">
        <div className="grid gap-6 md:grid-cols-[1.4fr_auto] md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-copper">
              Midland, Texas · Direct Founder Support
            </p>
            <h2 id={id + "-title"} className="mt-1 font-display text-2xl text-pine-deep sm:text-3xl">
              Payday support guarantee: real people answer the phone
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
              If something looks off on Friday morning before payroll goes out, you do not get stuck in a chat bot or a three-day ticket queue. Call{" "}
              <a href="tel:4329945563" className="whitespace-nowrap font-semibold text-pine-deep underline">
                432-994-5563
              </a>{" "}
              and you reach Gabriel Espinoza or Timothy Galloway right here in Midland, Texas. We include free hands-on setup and will review your first payroll run with you line by line before you finalize it.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href="tel:4329945563"
              className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white"
            >
              Call 432-994-5563
            </a>
            <Link
              href="/signup"
              className="inline-flex min-h-12 items-center rounded-full border border-line bg-paper px-5 text-sm font-semibold text-pine-deep"
            >
              Add your company
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
