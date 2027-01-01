"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, hoursLabel, money } from "@/lib/api";
import { formatDayLabel, formatRange, formatTime } from "@/lib/dates";
import { payFrequencyLabel, asPayFrequency } from "@/lib/pay-schedule";
import type { Employee } from "@/lib/types";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { MaskedMoney, PayRevealToggle } from "@/components/MaskedMoney";
import { ErrorBanner, PageHeader } from "@/components/ui";
import { ContractorW9Form } from "@/components/ContractorW9Form";
import { TimesheetAttestation } from "@/components/TimesheetAttestation";
import { useAccess } from "@/components/AccessProvider";

type MyPay = {
  companyName?: string;
  payFrequency?: string;
  employee: Employee;
  payday: string;
  hours: number;
  estimatedEarnings: number;
  ptoBalance: number;
  ptoRequests?: Array<{ id: number; startDate: string; endDate: string; hours: number; status: string; reason: string }>;
  nextShift?: { date: string; startTime: string; endTime: string } | null;
  stubs: Array<{
    runId: number;
    start: string;
    end: string;
    grossPay?: number;
    withholding?: number;
    netPay: number;
    status: string;
  }>;
  w2ByYear: Array<{
    year: number;
    wages: number;
    federalWithholding?: number;
    socialSecurity?: number;
    medicare?: number;
    stateWithholding?: number;
    withheld: number;
    netPay?: number;
  }>;
  documents: Array<{ id: number; title: string; category: string; requiresAck: boolean; acknowledged: boolean }>;
  w4: { filingStatus: string; extraWithholding: number };
};

export default function MyPayPage() {
  const access = useAccess();
  const linkedToEmployee = access.employeeId != null;
  const [data, setData] = useState<MyPay | null>(null);
  const [taxVault, setTaxVault] = useState<{
    workerType: "w2" | "1099";
    formType: "W-2" | "1099-NEC";
    maskedSsn: string;
    years: Array<{
      year: number;
      formType: "W-2" | "1099-NEC";
      maskedSsn: string;
      employerName: string;
      stateCode: string;
      wages: number;
      federalWithholding: number;
      socialSecurityTax: number;
      medicareTax: number;
      reportedTips: number;
      stateWithholding: number;
      netPay: number;
      meets1099Threshold: boolean;
      pdfUrl: string;
    }>;
  } | null>(null);
  const [error, setError] = useState("");
  const [section, setSection] = useState<"job" | "stubs" | "tax" | "documents" | "attestation">("job");
  const [payVisible, setPayVisible] = useState(false);

  useEffect(() => {
    if (!linkedToEmployee) {
      // Same message /api/my-pay returns (403) for sign-ins without a staff record, without making the request.
      setError("Link your staff record to open My Pay.");
      return;
    }
    api<MyPay>("/api/my-pay")
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load My Pay."));
    api<typeof taxVault>("/api/my-pay/tax-forms")
      .then((v) => setTaxVault(v))
      .catch(() => undefined);
  }, [linkedToEmployee]);

  const isContractor = data?.employee.workerType === "1099";
  const taxFormLabel = isContractor ? "1099-NEC" : "W-2";

  return (
    <div>
      <PageHeader
        eyebrow="Employee Portal"
        title="My Job Info, Pay Stubs & W-2"
        description="Everything from your job in one place: job details, pay stubs, year-to-date W-2 & tax totals, PTO, and company documents."
        actions={<PayRevealToggle visible={payVisible} onToggle={() => setPayVisible((open) => !open)} />}
      />
      <ErrorBanner message={error} />

      <nav aria-label="My Pay sections" className="mb-3 flex flex-wrap gap-2 print:hidden lg:mb-5">
        {(
          [
            ["job", "My Job Info"],
            ["stubs", "Pay Stubs"],
            ["tax", `${taxFormLabel} & Tax Docs`],
            ["documents", "Documents"],
            ["attestation", "Timesheet Attestation"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ${
              section === id ? "bg-pine text-white" : "border border-line bg-white text-pine-deep"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {data ? (
        <div className="grid gap-3 lg:gap-5">
          {/* 1. My Job Info Screen */}
          <section id="job-info" className={`scroll-mt-24 rounded-3xl border border-line bg-white p-3.5 lg:p-6 ${section === "job" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">My Job Info</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">
                  <EmployeeNameButton employeeId={data.employee.id}>
                    {data.employee.firstName} {data.employee.lastName}
                  </EmployeeNameButton>
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {data.employee.role}
                  {data.employee.departmentName ? ` · ${data.employee.departmentName}` : ""}
                  {data.companyName ? ` · ${data.companyName}` : ""}
                </p>
              </div>
              <span className="rounded-full bg-[#e7f1ff] px-3 py-1 text-xs font-semibold text-pine-deep">
                {isContractor ? "1099 Contractor" : "W-2 Employee"}
              </span>
            </div>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <InfoItem label="Employer / Company" value={data.companyName || "—"} />
              <InfoItem label="Job Title / Role" value={data.employee.role || "—"} />
              <InfoItem label="Department" value={data.employee.departmentName || "—"} />
              <InfoItem
                label="Pay Rate & Schedule"
                value={`${payVisible ? `${money(data.employee.payRate)}/hr` : "****"} · ${payFrequencyLabel(asPayFrequency(data.employee.payFrequency || data.payFrequency || "biweekly"))}`}
              />
              <InfoItem label="Hire / Start Date" value={data.employee.hireDate ? formatDayLabel(data.employee.hireDate) : "Not listed"} />
              <InfoItem label="Next Payday" value={formatDayLabel(data.payday)} />
              <InfoItem label="Email" value={data.employee.email || "—"} />
              <InfoItem label="Phone" value={data.employee.phone || "Not on file"} />
              <InfoItem
                label="Direct Deposit / Payout"
                value={
                  data.employee.bankAccountLast4
                    ? `${data.employee.bankAccountType === "savings" ? "Savings" : "Checking"} ending ••••${data.employee.bankAccountLast4}`
                    : "Paper check / Not set yet"
                }
              />
              <InfoItem
                label="W-4 Tax Withholding"
                value={
                  isContractor
                    ? "1099 Contractor (no W-4 withholding)"
                    : `${data.w4.filingStatus || "Default / Not on file"}${data.w4.extraWithholding ? ` · +${money(data.w4.extraWithholding)} extra` : ""}`
                }
              />
              <InfoItem
                label="Current Period Hours"
                value={`${hoursLabel(data.hours)} · est. ${payVisible ? money(data.estimatedEarnings) : "****"}`}
              />
              <InfoItem
                label="PTO Balance"
                value={`${data.ptoBalance} hours remaining`}
              />
            </dl>

            {isContractor ? <ContractorW9Form /> : null}

            {data.nextShift ? (
              <p className="mt-4 rounded-2xl bg-paper px-4 py-3 text-sm text-pine-deep">
                <strong>Next scheduled shift:</strong> {formatDayLabel(data.nextShift.date)} ·{" "}
                {formatTime(data.nextShift.startTime)} – {formatTime(data.nextShift.endTime)}{" "}
                <Link href="/schedule" className="ml-2 font-semibold text-pine underline">
                  View full schedule
                </Link>
              </p>
            ) : null}

            {(data.ptoRequests?.length ?? 0) > 0 ? (
              <div className="mt-4 rounded-2xl border border-line/80 bg-paper/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-pine-deep">Recent time-off (PTO) requests</h3>
                  <Link href="/pto" className="text-xs font-semibold text-pine underline">
                    Manage PTO
                  </Link>
                </div>
                <ul className="mt-2 grid gap-1.5 text-sm">
                  {data.ptoRequests!.map((req) => (
                    <li key={req.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {formatRange(req.startDate, req.endDate)} ({req.hours}h)
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium capitalize text-pine-deep border border-line">
                        {req.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* 2. Pay Stubs */}
          <section id="paystubs" className={`scroll-mt-24 rounded-3xl border border-line bg-white p-3.5 lg:p-6 ${section === "stubs" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pay history</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">Pay Stubs</h2>
              </div>
              <span className="text-xs text-muted">{data.stubs.length} pay stub{data.stubs.length === 1 ? "" : "s"}</span>
            </div>
            {data.stubs.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No pay stubs yet. Once your employer runs payroll, every stub appears here for viewing and printing.</p>
            ) : (
              <ul className="mt-4 grid gap-2.5">
                {data.stubs.map((stub) => (
                  <li key={stub.runId}>
                    <Link
                      href={`/paystubs/${stub.runId}/${data.employee.id}`}
                      className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-paper px-4 py-3 text-sm transition hover:border-pine sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-pine-deep">{formatRange(stub.start, stub.end)}</p>
                        <p className="text-xs text-muted">
                          {stub.grossPay != null ? `Gross ${payVisible ? money(stub.grossPay) : "****"}` : ""}
                          {stub.withholding != null ? ` · Taxes/Deductions ${payVisible ? money(stub.withholding) : "****"}` : ""}
                          {` · Status: ${stub.status}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-display text-xl text-pine-deep">
                          <MaskedMoney value={stub.netPay} visible={payVisible} />
                        </span>
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-pine border border-line">
                          Open &amp; Print
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 3. W-2 & Tax Documents */}
          <section id="w2" className={`scroll-mt-24 rounded-3xl border border-line bg-white p-3.5 lg:p-6 ${section === "tax" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">W-2 / 1099-NEC Vault</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">{taxFormLabel} &amp; Year-End Tax Summary</h2>
                <p className="mt-1 text-xs text-muted">
                  Protected self-service vault · SSN/TIN on file:{" "}
                  <span className="font-mono font-semibold text-pine-deep">{taxVault?.maskedSsn ?? "***-**-****"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-paper px-4 text-xs font-semibold text-pine-deep print:hidden"
              >
                Print {taxFormLabel} summary
              </button>
            </div>

            {data.w2ByYear.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No payroll tax totals recorded yet. Your year-to-date wages and taxes will appear here as soon as payroll runs are completed.
              </p>
            ) : (
              <div className="mt-4 grid gap-3">
                {data.w2ByYear.map((row) => (
                  <div key={row.year} className="rounded-2xl border border-line/80 bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-pine-deep">Tax Year {row.year} ({taxFormLabel} Summary)</p>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-pine-deep">
                          SSN/TIN: {taxVault?.maskedSsn ?? "***-**-****"}
                        </span>
                        <a
                          href={`/api/my-pay/tax-forms/${row.year}/pdf`}
                          className="rounded-full bg-pine px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                        >
                          Download Printable {taxFormLabel} PDF
                        </a>
                      </div>
                    </div>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">Gross Wages</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep"><MaskedMoney value={row.wages} visible={payVisible} /></dd>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">Federal Income Tax</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep"><MaskedMoney value={row.federalWithholding ?? 0} visible={payVisible} /></dd>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">Social Security Tax</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep"><MaskedMoney value={row.socialSecurity ?? 0} visible={payVisible} /></dd>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">Medicare Tax</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep"><MaskedMoney value={row.medicare ?? 0} visible={payVisible} /></dd>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">State Tax Withheld</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep"><MaskedMoney value={row.stateWithholding ?? 0} visible={payVisible} /></dd>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <dt className="text-xs text-muted">Total Withheld / Net Paid</dt>
                        <dd className="mt-0.5 font-semibold text-pine-deep">
                          <MaskedMoney value={row.withheld} visible={payVisible} /> / <MaskedMoney value={row.netPay ?? Math.max(0, row.wages - row.withheld)} visible={payVisible} />
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-muted">
              This summary reflects your recorded Blossom Payroll pay stubs for quick reference. Official filed {taxFormLabel} copies are issued by your employer after year-end.
              {isContractor ? null : (
                <>
                  {" "}
                  Under IRS rules (26 CFR § 31.6051-1(j)), you can always ask your employer for a paper copy of your official Form W-2. Your employer may deliver your official Form W-2 only electronically if you have affirmatively agreed to electronic delivery, and you may withdraw that agreement.
                </>
              )}
            </p>
          </section>

          {/* 4. Company Documents */}
          <section id="documents" className={`scroll-mt-24 rounded-3xl border border-line bg-white p-3.5 lg:p-6 ${section === "documents" ? "" : "hidden"}`}>
            <h2 className="font-display text-2xl text-pine-deep">Company Documents</h2>
            {data.documents.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No company documents uploaded yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {data.documents.map((doc) => (
                  <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-4 py-3 text-sm">
                    <span className="font-medium text-pine-deep">{doc.title}</span>
                    <span className="text-xs text-muted">
                      {doc.acknowledged ? "Acknowledged" : doc.requiresAck ? "Needs acknowledgment" : "Available"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={section === "attestation" ? "" : "hidden"}>
            <TimesheetAttestation />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-paper px-3.5 py-3">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-pine-deep break-words">{value}</dd>
    </div>
  );
}
