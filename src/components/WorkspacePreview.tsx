"use client";

import Link from "next/link";
import { useState } from "react";

type TabId = "payroll" | "employee" | "pos" | "timeclock";

const TABS: Array<{ id: TabId; label: string; shortLabel: string }> = [
  { id: "payroll", label: "Payroll Run", shortLabel: "Payroll" },
  { id: "employee", label: "Employee Portal", shortLabel: "Employee" },
  { id: "pos", label: "Blossom POS", shortLabel: "POS" },
  { id: "timeclock", label: "Time Clock & Shifts", shortLabel: "Time Clock" },
];

const SAMPLE_PAY_RUN = [
  { name: "Elena Morales", role: "Shift Lead", reg: "80.0h", ot: "3.5h", gross: "$1,874.25", withheld: "$291.40", net: "$1,582.85" },
  { name: "Marcus Reed", role: "Line Cook", reg: "76.0h", ot: "0.0h", gross: "$1,444.00", withheld: "$206.80", net: "$1,237.20" },
  { name: "Hannah Brooks", role: "Cashier", reg: "64.0h", ot: "0.0h", gross: "$1,024.00", withheld: "$139.25", net: "$884.75" },
  { name: "Devon Carter", role: "Prep & Stock", reg: "80.0h", ot: "2.0h", gross: "$1,494.00", withheld: "$218.10", net: "$1,275.90" },
  { name: "Sofia Patel", role: "Front Desk", reg: "72.0h", ot: "0.0h", gross: "$1,368.00", withheld: "$194.55", net: "$1,173.45" },
  { name: "Caleb Ortiz", role: "Technician", reg: "80.0h", ot: "4.0h", gross: "$2,150.00", withheld: "$354.90", net: "$1,795.10" },
  { name: "Nadia Kim", role: "Server", reg: "58.0h", ot: "0.0h", gross: "$1,182.00", withheld: "$162.30", net: "$1,019.70" },
  { name: "Trevor Hall", role: "Delivery", reg: "68.0h", ot: "0.0h", gross: "$1,224.00", withheld: "$169.80", net: "$1,054.20" },
];

const SAMPLE_SHIFTS = [
  { name: "Elena Morales", shift: "8:00 AM – 4:30 PM", status: "Clocked in · 7.5h today", alert: "Approaching 40h weekly OT" },
  { name: "Marcus Reed", shift: "9:00 AM – 5:00 PM", status: "Clocked in · 6.5h today", alert: null },
  { name: "Hannah Brooks", shift: "11:00 AM – 7:00 PM", status: "On 30-min meal break", alert: null },
  { name: "Devon Carter", shift: "2:00 PM – 10:00 PM", status: "Scheduled next", alert: null },
];

export function WorkspacePreview() {
  const [active, setActive] = useState<TabId>("payroll");

  return (
    <section
      id="workspace-preview"
      aria-labelledby="workspace-preview-heading"
      className="mx-auto max-w-6xl px-4 pb-12 sm:px-6"
    >
      <div className="rounded-[2rem] border border-line bg-white p-5 sm:p-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full border border-copper/35 bg-[#fff7fb] px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-copper">
              Sample workspace preview — illustrative data
            </span>
            <h2
              id="workspace-preview-heading"
              className="mt-3 font-display text-3xl leading-tight text-pine-deep sm:text-4xl"
            >
              See what your team actually uses before you sign up
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              Click through the four core views inside Blossom: running payroll, the dedicated Employee Portal, optional
              Blossom POS, and mobile time tracking. All names and dollar figures below are illustrative sample data.
            </p>
          </div>
          <Link
            href="/signup"
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
          >
            Start your own workspace
          </Link>
        </div>

        <div
          role="tablist"
          aria-label="Sample workspace views"
          className="mt-6 flex flex-wrap gap-2 border-b border-line pb-4"
        >
          {TABS.map((tab) => {
            const selected = active === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`preview-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`preview-panel-${tab.id}`}
                onClick={() => setActive(tab.id)}
                className={`inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition ${
                  selected
                    ? "bg-pine text-white"
                    : "border border-line bg-paper text-pine-deep hover:border-pine"
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {active === "payroll" ? (
          <div
            role="tabpanel"
            id="preview-panel-payroll"
            aria-labelledby="preview-tab-payroll"
            className="mt-5"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs uppercase tracking-wide text-muted">Sample pay run</p>
                <p className="mt-1 font-display text-2xl text-pine-deep">8 employees</p>
                <p className="mt-0.5 text-xs text-muted">Biweekly · Sample data</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs uppercase tracking-wide text-muted">Gross pay (incl. 9.5h OT)</p>
                <p className="mt-1 font-display text-2xl text-pine-deep">$11,760.25</p>
                <p className="mt-0.5 text-xs text-muted">Calculated from approved hours</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs uppercase tracking-wide text-muted">Est. withholding</p>
                <p className="mt-1 font-display text-2xl text-pine-deep">$1,737.10</p>
                <p className="mt-0.5 text-xs text-muted">Federal, FICA &amp; Medicare</p>
              </div>
              <div className="rounded-2xl border border-pine/30 bg-[#f4f8ff] p-4">
                <p className="text-xs uppercase tracking-wide text-copper">Total net pay</p>
                <p className="mt-1 font-display text-2xl text-pine-deep">$10,023.15</p>
                <p className="mt-0.5 text-xs text-muted">Ready for bank ACH or checks</p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Team member</th>
                    <th className="px-3 py-3 font-semibold">Reg</th>
                    <th className="px-3 py-3 font-semibold">OT</th>
                    <th className="px-3 py-3 font-semibold">Gross</th>
                    <th className="px-3 py-3 font-semibold">Withheld</th>
                    <th className="px-4 py-3 font-semibold">Net pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {SAMPLE_PAY_RUN.map((row) => (
                    <tr key={row.name}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-pine-deep">{row.name}</p>
                        <p className="text-xs text-muted">{row.role}</p>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{row.reg}</td>
                      <td className="px-3 py-2.5 text-muted">{row.ot}</td>
                      <td className="px-3 py-2.5 font-medium text-pine-deep">{row.gross}</td>
                      <td className="px-3 py-2.5 text-muted">{row.withheld}</td>
                      <td className="px-4 py-2.5 font-semibold text-pine-deep">{row.net}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4">
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex min-h-10 items-center rounded-full bg-pine px-4 text-xs font-semibold text-white">
                  Export NACHA .ach file
                </span>
                <span className="inline-flex min-h-10 items-center rounded-full border border-pine bg-white px-4 text-xs font-semibold text-pine-deep">
                  Print voucher checks (PDF)
                </span>
                <span className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-xs font-semibold text-pine-deep">
                  View EFTPS deposit summary
                </span>
              </div>
              <p className="text-xs text-muted">
                Self-service exports: upload the .ach file to your bank and submit tax deposits through EFTPS or your CPA.
              </p>
            </div>
          </div>
        ) : null}

        {active === "employee" ? (
          <div
            role="tabpanel"
            id="preview-panel-employee"
            aria-labelledby="preview-tab-employee"
            className="mt-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pine/30 bg-[#f4f8ff] px-4 py-3 text-sm">
              <p className="font-medium text-pine-deep">
                Employee Portal · <span className="text-copper">No company setup required for staff</span>
              </p>
              <Link href="/employee" className="text-xs font-semibold text-pine underline">
                Open Employee Portal info
              </Link>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">Upcoming shifts</p>
                <ul className="mt-2.5 grid gap-2 text-sm">
                  <li className="rounded-xl bg-white px-3 py-2">
                    <p className="font-medium text-pine-deep">Thu · 8:00 AM – 4:30 PM</p>
                    <p className="text-xs text-muted">Main Store · Shift Lead</p>
                  </li>
                  <li className="rounded-xl bg-white px-3 py-2">
                    <p className="font-medium text-pine-deep">Fri · 8:00 AM – 4:30 PM</p>
                    <p className="text-xs text-muted">Main Store · Shift Lead</p>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">Timesheets &amp; Latest Pay Stub</p>
                <p className="mt-2 font-display text-2xl text-pine-deep">38.5 hrs</p>
                <p className="text-xs text-muted">Approved this pay period</p>
                <div className="mt-3 rounded-xl bg-white px-3 py-2.5 text-sm">
                  <p className="font-medium text-pine-deep">Latest net pay: $1,582.85</p>
                  <p className="text-xs text-muted">Printable pay stub PDF available anytime</p>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">W-2 Summary &amp; PTO</p>
                <div className="mt-2 rounded-xl bg-white px-3 py-2.5 text-sm">
                  <p className="font-medium text-pine-deep">YTD Wages: $34,820.00</p>
                  <p className="text-xs text-muted">YTD Withheld: $5,412.60 · Printable W-2 summary</p>
                </div>
                <div className="mt-2 rounded-xl bg-white px-3 py-2.5 text-sm">
                  <p className="font-medium text-pine-deep">PTO balance: 24.0 hours</p>
                  <p className="text-xs text-muted">Request time off in one tap</p>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-line bg-paper p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-copper">My Job Info (Sample)</p>
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-white p-3">
                  <dt className="text-xs text-muted">Role &amp; Department</dt>
                  <dd className="mt-0.5 font-semibold text-pine-deep">Shift Lead · Operations</dd>
                </div>
                <div className="rounded-xl bg-white p-3">
                  <dt className="text-xs text-muted">Pay Rate &amp; Schedule</dt>
                  <dd className="mt-0.5 font-semibold text-pine-deep">$22.00/hr · Biweekly</dd>
                </div>
                <div className="rounded-xl bg-white p-3">
                  <dt className="text-xs text-muted">Worker Type</dt>
                  <dd className="mt-0.5 font-semibold text-pine-deep">W-2 Employee</dd>
                </div>
                <div className="rounded-xl bg-white p-3">
                  <dt className="text-xs text-muted">Payout Method</dt>
                  <dd className="mt-0.5 font-semibold text-pine-deep">Bank ACH ••••4821</dd>
                </div>
              </dl>
            </div>
          </div>
        ) : null}

        {active === "pos" ? (
          <div
            role="tabpanel"
            id="preview-panel-pos"
            aria-labelledby="preview-tab-pos"
            className="mt-5"
          >
            <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="rounded-2xl border border-line bg-paper p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-copper">
                    Touchscreen Register · $100/mo optional add-on
                  </p>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-pine-deep">
                    Sample order #1042
                  </span>
                </div>
                <ul className="mt-3 divide-y divide-line rounded-2xl bg-white px-4 text-sm">
                  <li className="flex items-center justify-between py-2.5">
                    <span>2× Brisket Taco Plate</span>
                    <span className="font-medium text-pine-deep">$29.00</span>
                  </li>
                  <li className="flex items-center justify-between py-2.5">
                    <span>1× Iced Horchata Latte</span>
                    <span className="font-medium text-pine-deep">$5.50</span>
                  </li>
                  <li className="flex items-center justify-between py-2.5 text-muted">
                    <span>Sales tax (8.25%)</span>
                    <span>$2.85</span>
                  </li>
                  <li className="flex items-center justify-between py-2.5 text-pine">
                    <span className="font-medium">Tip (synced to shift payroll)</span>
                    <span className="font-semibold">$6.00</span>
                  </li>
                  <li className="flex items-center justify-between py-3 text-base font-semibold text-pine-deep">
                    <span>Order total</span>
                    <span>$43.35</span>
                  </li>
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="inline-flex min-h-10 items-center rounded-full bg-pine px-4 text-xs font-semibold text-white">
                    USB / Bluetooth Barcode Ready
                  </span>
                  <span className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-xs font-semibold text-pine-deep">
                    80mm Thermal Receipt + Cash Drawer
                  </span>
                </div>
              </div>

              <div className="grid gap-3">
                <div className="rounded-2xl border border-line bg-paper p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-copper">Live Daily Labor vs. Sales (Sample)</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl bg-white p-3">
                      <dt className="text-xs text-muted">Today&apos;s sales</dt>
                      <dd className="mt-0.5 font-display text-2xl text-pine-deep">$3,420</dd>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <dt className="text-xs text-muted">Clocked labor</dt>
                      <dd className="mt-0.5 font-display text-2xl text-pine-deep">$786</dd>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <dt className="text-xs text-muted">Labor margin</dt>
                      <dd className="mt-0.5 font-display text-2xl text-pine">23.0%</dd>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <dt className="text-xs text-muted">Synced tips</dt>
                      <dd className="mt-0.5 font-display text-2xl text-pine-deep">$418</dd>
                    </div>
                  </dl>
                </div>
                <div className="rounded-2xl border border-pine/30 bg-[#f4f8ff] p-4 text-sm">
                  <p className="font-semibold text-pine-deep">Includes Bin Charts &amp; Food Waste Control</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    Add Blossom POS to any payroll tier for a flat $100/mo ($1,000/yr) — works on iPads, Android
                    tablets, and touchscreen POS terminals with zero per-register fees.
                  </p>
                  <Link href="/pos" className="mt-2 inline-block text-xs font-semibold text-pine underline">
                    Explore Blossom POS
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {active === "timeclock" ? (
          <div
            role="tabpanel"
            id="preview-panel-timeclock"
            aria-labelledby="preview-tab-timeclock"
            className="mt-5"
          >
            <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
              <div className="rounded-2xl border border-line bg-paper p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">Mobile Time Clock (Sample)</p>
                <p className="mt-2 font-display text-3xl text-pine-deep">07:32:18</p>
                <p className="mt-1 text-xs text-muted">Geofenced at Main Store · Meal &amp; break tracking active</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="inline-flex min-h-10 items-center rounded-full bg-pine px-4 text-xs font-semibold text-white">
                    Clock Out
                  </span>
                  <span className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-xs font-semibold text-pine-deep">
                    Start Meal Break
                  </span>
                </div>
                <div className="mt-4 rounded-xl border border-copper/35 bg-[#fff7fb] p-3 text-xs text-pine-deep">
                  <span className="font-semibold text-copper">Overtime alert:</span> Elena Morales is at 38.5 hours
                  this week (1.5h before 40h FLSA overtime).
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-paper p-4 sm:p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-copper">Active Shift Roster (Sample)</p>
                <ul className="mt-3 grid gap-2.5 text-sm">
                  {SAMPLE_SHIFTS.map((item) => (
                    <li
                      key={item.name}
                      className="flex flex-col gap-1 rounded-2xl bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-medium text-pine-deep">{item.name}</p>
                        <p className="text-xs text-muted">{item.shift}</p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-xs font-medium text-pine-deep">{item.status}</p>
                        {item.alert ? (
                          <p className="text-xs font-semibold text-copper">{item.alert}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
