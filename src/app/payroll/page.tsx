"use client";

import { ContractorW9Status } from "@/components/ContractorW9Status";

import { PlanCapacityBanner } from "@/components/PlanCapacityBanner";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download, FileSpreadsheet, Landmark, Mail, Printer, Search } from "lucide-react";
import { api, hoursLabel, money } from "@/lib/api";
import { businessToday, formatDayLabel, formatRange, lastClosedPayPeriod, shiftPayPeriod } from "@/lib/dates";
import { payFrequencyLabel } from "@/lib/pay-schedule";
import type { PayFrequency, PayStub, PayrollException } from "@/lib/types";
import { ManagerOnly, useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { CheckPayrollPanel } from "@/components/CheckPayrollPanel";
import { PayrollCompletionGuide } from "@/components/PayrollCompletionGuide";
import { OffCyclePayrollPanel } from "@/components/OffCyclePayrollPanel";
import { TaxCalendarPanel } from "@/components/TaxCalendarPanel";
import { LocationsTipCreditPanel } from "@/components/LocationsTipCreditPanel";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";
import { EMPLOYER_RESPONSIBILITY_NOTICE, PAYROLL_CERTIFICATION_TEXT } from "@/lib/compliance-copy";

type PayrollResponse = {
  start: string;
  end: string;
  frequency: PayFrequency;
  paySchedule: PayFrequency;
  payday: string;
  status: "preview" | "processed" | "paid";
  canRun: boolean;
  canMarkPaid: boolean;
  exceptions: PayrollException[];
  stubs: PayStub[];
  totals: {
    employees: number;
    regularHours: number;
    overtimeHours: number;
    tips: number;
    grossTotal: number;
    withholdingTotal: number;
    employeeTaxTotal?: number;
    employerTaxTotal?: number;
    cashNeeded?: number;
    netTotal: number;
  };
  warnings?: Array<{ employeeId: number; employeeName: string; detail: string; href: string }>;
  history: {
    id: number;
    start: string;
    end: string;
    frequency: PayFrequency;
    status: string;
    grossTotal: number;
    netTotal: number;
  }[];
  autoPayroll?: {
    enabled: boolean;
    runDay: number;
    nextRunOn: string | null;
    pausedReason: string;
    lastCheckAt: string | null;
    paySchedule: PayFrequency;
  };
};

type DepositSummary = {
  runId: number;
  employeeCount: number;
  federalIncomeTax: number;
  employeeSocialSecurity: number;
  employerSocialSecurity: number;
  employeeMedicare: number;
  additionalMedicare: number;
  employerMedicare: number;
  totalForm941Deposit: number;
  futaAccrual: number;
  stateWithholding: number;
  sutaRatePercent?: number;
  sutaTaxableWages?: number;
  sutaEstimate?: number;
};

export default function PayrollPage() {
  const access = useAccess();
  if (access.level !== "manager") return <ManagerOnly>{null}</ManagerOnly>;
  return <PayrollRegister />;
}

function PayrollRegister() {
  const access = useAccess();
  const [frequency, setFrequency] = useState<PayFrequency>("biweekly");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<PayrollResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stub, setStub] = useState<PayStub | null>(null);
  const [achBusy, setAchBusy] = useState(false);
  const [achError, setAchError] = useState("");
  const [achNote, setAchNote] = useState("");
  const [emailReportsBusy, setEmailReportsBusy] = useState<number | null>(null);
  const [emailReportsMessage, setEmailReportsMessage] = useState("");
  const [emailReportsError, setEmailReportsError] = useState("");
  const [deposit, setDeposit] = useState<DepositSummary | null>(null);
  const [staffOptions, setStaffOptions] = useState<Array<{ id: number; firstName: string; lastName: string; role: string; departmentName: string; workerType?: string }>>([]);
  const [taxYear, setTaxYear] = useState(() => businessToday().slice(0, 4));

  useEffect(() => {
    api<{ employees: Array<{ id: number; firstName: string; lastName: string; role: string; departmentName: string; workerType?: string }> }>("/api/employees")
      .then((res) => setStaffOptions(res.employees ?? []))
      .catch(() => undefined);
  }, []);
  const [taxQuarter, setTaxQuarter] = useState<1 | 2 | 3 | 4>(() => {
    const month = Number(businessToday().slice(5, 7));
    if (month <= 3) return 1;
    if (month <= 6) return 2;
    if (month <= 9) return 3;
    return 4;
  });
  const [worksheetPreview, setWorksheetPreview] = useState<null | {
    kind: "941" | "940" | "1099";
    title: string;
    lines: Array<{ label: string; value: string }>;
    disclaimer: string;
  }>(null);
  const [worksheetBusy, setWorksheetBusy] = useState(false);
  const [achSettingsOpen, setAchSettingsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [certified, setCertified] = useState(false);
  const [signOffName, setSignOffName] = useState("");
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [duplicateNote, setDuplicateNote] = useState("");

  async function load(nextStart = start, nextEnd = end, nextFrequency = frequency) {
    try {
      const result = await api<PayrollResponse>(
        `/api/payroll?start=${nextStart}&end=${nextEnd}&frequency=${nextFrequency}`,
      );
      setData(result);
      setPaySchedule(result.paySchedule);
      setFrequency(result.frequency);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load payroll.");
    }
  }

  useEffect(() => {
    api<{ company: { paySchedule: PayFrequency } }>("/api/company")
      .then((result) => {
        const schedule = result.company.paySchedule;
        const closed = lastClosedPayPeriod(businessToday(), schedule);
        setPaySchedule(schedule);
        setFrequency(schedule);
        setStart(closed.start);
        setEnd(closed.end);
        setReady(true);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the payroll schedule."));
  }, []);

  useEffect(() => {
    if (!ready || !start || !end) return;
    void load(start, end, frequency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, start, end, frequency]);

  function shiftPeriod(direction: number) {
    const next = shiftPayPeriod({ start, end }, frequency, direction);
    setStart(next.start);
    setEnd(next.end);
  }

  async function runPayroll() {
    setBusy(true);
    try {
      await api("/api/payroll/run", {
        method: "POST",
        body: JSON.stringify({ start, end, frequency, certified, signOffName }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run payroll.");
    } finally {
      setBusy(false);
    }
  }

  async function savePayrollMode(next: { paySchedule?: PayFrequency; autoPayrollEnabled?: boolean; autoPayrollRunDay?: number }) {
    setSavingSchedule(true);
    try {
      await api("/api/payroll-settings", {
        method: "PATCH",
        body: JSON.stringify(next),
      });
      if (next.paySchedule) {
        const closed = lastClosedPayPeriod(businessToday(), next.paySchedule);
        setPaySchedule(next.paySchedule);
        setFrequency(next.paySchedule);
        setStart(closed.start);
        setEnd(closed.end);
      } else {
        await load();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save payroll settings.");
    } finally {
      setSavingSchedule(false);
    }
  }

  async function markPaid() {
    setBusy(true);
    try {
      await api("/api/payroll/pay", { method: "POST", body: JSON.stringify({ start, end, frequency }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark payroll paid.");
    } finally {
      setBusy(false);
    }
  }

  const currentRun = data?.history.find(
    (item) => item.start === start && item.end === end && item.frequency === frequency,
  );

  async function downloadAch() {
    if (!currentRun) return;
    setAchBusy(true);
    setAchError("");
    setAchNote("");
    try {
      const response = await fetch(`/api/payroll/runs/${currentRun.id}/nacha`);
      if (!response.ok) {
        const problem = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
        setAchError(problem.error || "Could not create the bank ACH file.");
        if (problem.code === "company_ach_settings_required") setAchSettingsOpen(true);
        return;
      }
      const blob = await response.blob();
      const skipped = Number(response.headers.get("x-ach-skipped") ?? "0");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `blossom-payroll-${currentRun.id}.ach`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      if (skipped > 0) {
        setAchNote(
          `${skipped} employee${skipped === 1 ? " was" : "s were"} left out of the ACH file because they have no net pay or no valid direct deposit details. Add their bank details under People if they should be paid by direct deposit.`,
        );
      }
    } catch {
      setAchError("Could not create the bank ACH file.");
    } finally {
      setAchBusy(false);
    }
  }

  async function emailReportsToOwner(runId: number) {
    setEmailReportsBusy(runId);
    setEmailReportsMessage("");
    setEmailReportsError("");
    try {
      const result = await api<{ recipient: string; attachments: string[]; achIncluded: boolean; achNote: string }>(
        `/api/payroll/runs/${runId}/email-reports`,
        { method: "POST" },
      );
      const count = result.attachments.length;
      setEmailReportsMessage(
        `All ${count} payroll report${count === 1 ? "" : "s"} for this run were emailed to ${result.recipient}.` +
          (result.achIncluded ? "" : ` ${result.achNote}`),
      );
    } catch (err) {
      setEmailReportsError(err instanceof Error ? err.message : "Could not email the payroll reports.");
    } finally {
      setEmailReportsBusy(null);
    }
  }

  const depositRunId = currentRun?.id ?? null;
  useEffect(() => {
    setDeposit(null);
    if (!depositRunId) return;
    let cancelled = false;
    api<{ summary: DepositSummary }>(`/api/payroll/runs/${depositRunId}/deposit-summary`)
      .then((result) => {
        if (!cancelled) setDeposit(result.summary);
      })
      .catch(() => {
        if (!cancelled) setDeposit(null);
      });
    return () => {
      cancelled = true;
    };
  }, [depositRunId]);

  async function previewWorksheet(kind: "941" | "940" | "1099") {
    setWorksheetBusy(true);
    setError("");
    try {
      if (kind === "941") {
        const res = await api<{
          worksheet: {
            year: number;
            quarter: number;
            employeeCount: number;
            wagesTipsOtherComp: number;
            federalIncomeTaxWithheld: number;
            taxableSocialSecurityWages: number;
            socialSecurityTax: number;
            taxableMedicareWages: number;
            medicareTax: number;
            additionalMedicareWages: number;
            additionalMedicareTax: number;
            totalTaxLiability: number;
            disclaimer: string;
          };
        }>(`/api/year-end/form-941?year=${taxYear}&quarter=${taxQuarter}`);
        const w = res.worksheet;
        setWorksheetPreview({
          kind: "941",
          title: `Form 941 Worksheet - ${w.year} Q${w.quarter}`,
          lines: [
            { label: "Line 1 · W-2 employees paid", value: String(w.employeeCount) },
            { label: "Line 2 · Wages, tips, other comp", value: money(w.wagesTipsOtherComp) },
            { label: "Line 3 · Federal income tax withheld", value: money(w.federalIncomeTaxWithheld) },
            { label: "Line 5a · Taxable SS wages / tax (12.4%)", value: `${money(w.taxableSocialSecurityWages)} → ${money(w.socialSecurityTax)}` },
            { label: "Line 5c · Taxable Medicare wages / tax (2.9%)", value: `${money(w.taxableMedicareWages)} → ${money(w.medicareTax)}` },
            { label: "Line 5d · Additional Medicare (>$200k, 0.9%)", value: `${money(w.additionalMedicareWages)} → ${money(w.additionalMedicareTax)}` },
            { label: "Line 6 / 10 · Total Form 941 tax liability", value: money(w.totalTaxLiability) },
          ],
          disclaimer: w.disclaimer,
        });
      } else if (kind === "940") {
        const res = await api<{
          worksheet: {
            year: number;
            employeeCount: number;
            totalPayments: number;
            paymentsExemptOrExcess: number;
            totalFutaTaxableWages: number;
            netFutaTax: number;
            blossomPeriodFutaTax: number;
            disclaimer: string;
          };
        }>(`/api/year-end/form-940?year=${taxYear}`);
        const w = res.worksheet;
        setWorksheetPreview({
          kind: "940",
          title: `Form 940 FUTA Worksheet - ${w.year}`,
          lines: [
            { label: "W-2 employees with wages", value: String(w.employeeCount) },
            { label: "Line 3 · Total W-2 payments", value: money(w.totalPayments) },
            { label: "Line 5 · Payments over $7,000 cap", value: money(w.paymentsExemptOrExcess) },
            { label: "Line 7 · Total taxable FUTA wages", value: money(w.totalFutaTaxableWages) },
            { label: "Line 8 · Net FUTA tax (0.6%)", value: money(w.netFutaTax) },
            { label: "Blossom-period FUTA tax (after prior YTD)", value: money(w.blossomPeriodFutaTax) },
          ],
          disclaimer: w.disclaimer,
        });
      } else {
        const res = await api<{
          year: number;
          threshold: number;
          flaggedCount: number;
          contractors: Array<{
            contractorName: string;
            totalPaid: number;
            requires1099Nec: boolean;
          }>;
        }>(`/api/year-end/1099-nec?year=${taxYear}`);
        setWorksheetPreview({
          kind: "1099",
          title: `1099-NEC Contractor Summary - ${res.year}`,
          lines:
            res.contractors.length === 0
              ? [{ label: "1099 contractors", value: "None recorded yet" }]
              : [
                  { label: "Contractors meeting $600 threshold", value: `${res.flaggedCount} of ${res.contractors.length}` },
                  ...res.contractors.map((c) => ({
                    label: `${c.contractorName} (${c.requires1099Nec ? "1099-NEC required" : "Under $600"})`,
                    value: money(c.totalPaid),
                  })),
                ],
          disclaimer:
            "1099-NEC contractor summary for employer/CPA filing. Blossom does not e-file Form 1099-NEC.",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the tax worksheet.");
    } finally {
      setWorksheetBusy(false);
    }
  }

  function duplicateLastPayRun() {
    const latest = data?.history[0];
    if (!latest) return;
    const next = shiftPayPeriod({ start: latest.start, end: latest.end }, latest.frequency, 1);
    const nextStart = next.start;
    const nextEnd = next.end;
    setFrequency(latest.frequency);
    setStart(nextStart);
    setEnd(nextEnd);
    setDuplicateNote(
      `Loaded next ${payFrequencyLabel(latest.frequency).toLowerCase()} period (${formatRange(nextStart, nextEnd)}) from your last pay run's active roster and settings.`,
    );
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleStubs = (data?.stubs ?? []).filter((row) => {
    if (!normalizedSearch) return true;
    return `${row.employeeName} ${row.role} ${row.departmentName} ${row.workerType ?? "w2"}`
      .toLowerCase()
      .includes(normalizedSearch);
  });
  const visibleHistory = (data?.history ?? []).filter((item) => {
    if (!normalizedSearch) return true;
    return `${item.start} ${item.end} ${item.status} ${payFrequencyLabel(item.frequency)}`
      .toLowerCase()
      .includes(normalizedSearch);
  });

  return (
    <div>
      <PageHeader
        eyebrow="Payroll"
        title="Pay register"
        description="Approved hours become gross pay, with overtime and tips. Federal, state, Social Security, and Medicare withholding come off each stub. Blossom does not file or pay payroll taxes. Your business or your CPA files and pays them."
        actions={
          <div className="flex flex-wrap gap-2">
            {data?.history && data.history.length > 0 ? (
              <Button variant="secondary" onClick={duplicateLastPayRun}>
                <Copy size={16} />
                Duplicate Last Pay Run
              </Button>
            ) : null}
            {start && end ? (
              <a
                href={`/api/payroll/export?start=${start}&end=${end}&frequency=${frequency}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={16} />
                Export CSV
              </a>
            ) : null}
          </div>
        }
      />
      <PlanCapacityBanner />
      <ErrorBanner message={error} />
      <ErrorBanner message={achError} />
      {duplicateNote ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-pine/25 bg-[#f4f8ff] px-4 py-3 text-sm text-pine-deep">
          <span>{duplicateNote}</span>
          <button type="button" className="text-xs font-medium text-muted" onClick={() => setDuplicateNote("")}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="mb-4 rounded-3xl border border-line bg-paper p-4 text-sm">
        <p className="font-medium text-pine-deep">How payouts &amp; tax filings work</p>
        <div className="mt-2 grid gap-2 text-muted sm:grid-cols-2">
          <p>
            <strong className="text-ink">1. Pay your team:</strong> Blossom calculates gross pay, taxes, and net pay and builds each pay stub. After you run payroll, download the{" "}
            <strong className="text-ink">Bank ACH (.ach)</strong> file to upload to your business bank&apos;s ACH portal, or export the{" "}
            <strong className="text-ink">Payroll CSV</strong> to pay by bank transfer or paper check. Blossom does not automatically debit your bank account.
          </p>
          <p>
            <strong className="text-ink">2. File &amp; remit taxes:</strong> Use the{" "}
            <strong className="text-ink">Form 941</strong> (quarterly), <strong className="text-ink">Form 940</strong> (annual FUTA),{" "}
            <strong className="text-ink">W-2</strong>, and <strong className="text-ink">1099-NEC</strong> worksheets below to file and pay through EFTPS / your state portal or hand straight to your CPA.
          </p>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          Automated ACH direct deposit and automated tax filing through Check are not live yet unless the Check panel below shows your company
          connected and approved in Check production. Blossom Payroll is not a bank or money transmitter and does not hold payroll funds.
          Calculations are estimates to review and are not tax, legal, or accounting advice.
        </p>
      </section>

      <div className="mb-4 rounded-3xl border border-line bg-card p-4">
        <p className="text-xs uppercase tracking-wide text-muted">Company payroll schedule</p>
        <div className="mt-3 max-w-md">
          <PayScheduleSelect
            value={paySchedule}
            onChange={(value) => {
              void savePayrollMode({ paySchedule: value });
            }}
          />
        </div>
        <div className="mt-4 grid gap-2">
          <p className="text-sm font-medium">Payroll run mode</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={data?.autoPayroll?.enabled ? "secondary" : "primary"}
              disabled={savingSchedule}
              onClick={() => void savePayrollMode({ autoPayrollEnabled: false })}
            >
              Click-to-Run (Manual)
            </Button>
            <Button
              variant={data?.autoPayroll?.enabled ? "primary" : "secondary"}
              disabled={savingSchedule}
              onClick={() => void savePayrollMode({ autoPayrollEnabled: true })}
            >
              Automatic Payroll
            </Button>
          </div>
          <p className="text-sm text-muted">
            {data?.autoPayroll?.enabled
              ? `Automatic Payroll is on. The next time you open Payroll on or after ${data.autoPayroll.nextRunOn ?? "the day the current period closes"}, Blossom prepares the closed pay period for you if there are no timesheet, I-9, or W-4 issues. You still send payment through your bank.`
              : "Manual payroll stays click-to-run. Review the register, then run payroll after the period closes."}
          </p>
          {data?.autoPayroll?.enabled && data.autoPayroll.pausedReason ? (
            <p className="rounded-2xl border border-line bg-paper px-3 py-3 text-sm text-alert">{data.autoPayroll.pausedReason}</p>
          ) : null}
        </div>
        <p className="mt-3 text-sm text-muted">
          {paySchedule === "weekly"
            ? "This company pays every week. Pay periods run Monday through Sunday, and payday is the following Friday."
            : "This company pays every other week. Pay periods cover two weeks, Monday through Sunday, and payday is the Friday after the period closes."}{" "}
          Employers pay their team by uploading the generated bank ACH file, or by paying however they normally pay. Change the schedule here or in Company settings.
        </p>
        {frequency !== paySchedule ? (
          <p className="mt-2 text-sm text-muted">
            This register is a {payFrequencyLabel(frequency).toLowerCase()} payroll run from history. New payroll uses the {payFrequencyLabel(paySchedule).toLowerCase()} schedule.
          </p>
        ) : null}
      </div>

      <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-line bg-card px-3 py-3">
        <Button variant="secondary" onClick={() => shiftPeriod(-1)} aria-label="Previous pay period" disabled={!ready}>
          <ChevronLeft size={16} />
        </Button>
        <div className="text-center">
          <p className="font-medium">{start && end ? formatRange(start, end) : "Loading pay period…"}</p>
          <p className="text-xs text-muted">Payday {data ? formatDayLabel(data.payday) : "—"}</p>
        </div>
        <Button variant="secondary" onClick={() => shiftPeriod(1)} aria-label="Next pay period" disabled={!ready}>
          <ChevronRight size={16} />
        </Button>
      </div>

      {data ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            {data.canRun ? (
              <Button onClick={() => setReviewOpen(true)} disabled={busy}>
                Review and run payroll
              </Button>
            ) : null}
            {data.canMarkPaid ? (
              <Button onClick={() => void markPaid()} disabled={busy}>
                Mark paid
              </Button>
            ) : null}
            {currentRun ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm("Void this payroll run? Hours can be paid again after the void.")) return;
                  setBusy(true);
                  void api("/api/payroll/off-cycle", { method: "PUT", body: JSON.stringify({ runId: currentRun.id }) })
                    .then(() => load())
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not void this payroll."))
                    .finally(() => setBusy(false));
                }}
              >
                Void payroll
              </Button>
            ) : null}
            {currentRun ? (
              <Button variant="secondary" onClick={() => void downloadAch()} disabled={achBusy}>
                <Landmark size={16} />
                {achBusy ? "Preparing…" : "Download Bank ACH File (.ach)"}
              </Button>
            ) : null}
            {currentRun ? (
              <Button
                variant="secondary"
                onClick={() => void emailReportsToOwner(currentRun.id)}
                disabled={emailReportsBusy !== null}
              >
                <Mail size={16} />
                {emailReportsBusy === currentRun.id ? "Emailing…" : "Email Reports to Owner"}
              </Button>
            ) : null}
            {currentRun ? (
              <a
                href={`/api/payroll/runs/${currentRun.id}/checks`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Printer size={16} />
                Print Payroll Checks
              </a>
            ) : null}
            {currentRun ? (
              <a
                href={`/api/payroll/runs/${currentRun.id}/journal`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <FileSpreadsheet size={16} />
                Accounting Journal Entry CSV
              </a>
            ) : null}
            {currentRun ? (
              <a
                href={`/api/payroll/cpa-bundle?runId=${currentRun.id}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={16} />
                CPA Export Bundle (ZIP)
              </a>
            ) : start && end ? (
              <a
                href={`/api/payroll/cpa-bundle?start=${start}&end=${end}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={16} />
                CPA Export Bundle (ZIP)
              </a>
            ) : null}
            <Button variant="ghost" onClick={() => setAchSettingsOpen(true)}>
              Bank ACH settings
            </Button>
            {!data.canRun && data.status === "preview" ? (
              <p className="text-sm text-muted">
                {data.end >= businessToday()
                  ? "This period is still open. Preview the register now and run payroll after it closes."
                  : frequency !== paySchedule
                    ? "New payroll uses the company schedule. Open a current pay period to run payroll."
                    : "Resolve every pending or flagged timesheet before running payroll."}
              </p>
            ) : null}
          </div>

          {currentRun ? (
            <p className="-mt-2 mb-4 text-sm text-muted">
              Upload the <strong className="text-ink">.ach</strong> file directly to your business bank&apos;s ACH portal to pay
              staff via direct deposit, or print checks on standard check stock.
            </p>
          ) : data.status === "preview" ? (
            <p className="-mt-2 mb-4 text-sm text-muted">
              Run payroll for this period to download a standard NACHA bank ACH (.ach) file for direct deposit.
            </p>
          ) : null}
          {achNote ? <p className="mb-4 text-sm text-muted">{achNote}</p> : null}
          {emailReportsMessage ? (
            <p role="status" className="mb-4 rounded-2xl border border-pine/25 bg-[#f4f8ff] px-4 py-3 text-sm text-pine-deep">
              {emailReportsMessage}
            </p>
          ) : null}
          {emailReportsError ? (
            <p role="alert" className="mb-4 text-sm text-red-700">
              {emailReportsError}
            </p>
          ) : null}

          {currentRun ? (
            <PayrollCompletionGuide
              runId={currentRun.id}
              achBusy={achBusy}
              onDownloadAch={() => void downloadAch()}
              onOpenBankSetup={() => setAchSettingsOpen(true)}
            />
          ) : null}

          {currentRun && deposit ? (
            <section className="mb-4 rounded-3xl border border-line bg-card p-4" aria-labelledby="eftps-deposit-title">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="eftps-deposit-title" className="font-medium">
                  Federal tax deposit for this pay run (EFTPS)
                </h2>
                <a
                  href="https://www.eftps.gov"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-pine underline"
                >
                  Pay at EFTPS.gov
                </a>
              </div>
              <p className="mt-1 text-xs text-muted">
                Blossom does not move or remit tax money. Use these amounts to schedule your own federal deposit in EFTPS.
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <DepositRow label="Employee federal income tax withheld" value={money(deposit.federalIncomeTax)} />
                <DepositRow label="Employee Social Security (6.2%)" value={money(deposit.employeeSocialSecurity)} />
                <DepositRow label="Employer Social Security (6.2%)" value={money(deposit.employerSocialSecurity)} />
                <DepositRow label="Employee Medicare (1.45%)" value={money(deposit.employeeMedicare)} />
                {deposit.additionalMedicare > 0 ? (
                  <DepositRow label="Additional Medicare Tax withheld (0.9%)" value={money(deposit.additionalMedicare)} />
                ) : null}
                <DepositRow label="Employer Medicare (1.45%)" value={money(deposit.employerMedicare)} />
                <div className="flex items-center justify-between gap-3 border-t border-line pt-1 font-semibold sm:col-span-2">
                  <dt>Total Form 941 deposit</dt>
                  <dd>{money(deposit.totalForm941Deposit)}</dd>
                </div>
                <DepositRow label="FUTA accrual this run (Form 940, deposited separately)" value={money(deposit.futaAccrual)} />
                {deposit.sutaEstimate != null ? (
                  <DepositRow
                    label={"Texas SUTA estimate (" + deposit.sutaRatePercent + "% on first $9,000 per employee, estimate)"}
                    value={money(deposit.sutaEstimate)}
                  />
                ) : null}
                {deposit.stateWithholding > 0 ? (
                  <DepositRow label="State income tax withheld (state portal, not EFTPS)" value={money(deposit.stateWithholding)} />
                ) : null}
              </dl>
              <p className="mt-2 text-xs text-muted">
                Your deposit schedule (monthly or semiweekly) depends on your IRS lookback period. FUTA is deposited quarterly
                once it exceeds $500.
              </p>
            </section>
          ) : null}

          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Gross pay" value={money(data.totals.grossTotal)} hint={`${data.totals.employees} pay stubs`} />
            <Kpi label="Net pay" value={money(data.totals.netTotal)} hint={`Withheld ${money(data.totals.withholdingTotal)}`} />
            <Kpi label="Overtime" value={hoursLabel(data.totals.overtimeHours)} hint={`Regular ${hoursLabel(data.totals.regularHours)}`} />
            <Kpi label="Tips" value={money(data.totals.tips)} hint="Included in gross pay" />
          </div>

          <section className="mb-4 rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-2 font-medium">Off-cycle / supplemental earnings</h2>
            <p className="mb-3 text-sm text-muted">Add a bonus, commission, or reimbursement before the next payroll run. Bonuses use the 22% supplemental federal rate, or 37% above $1 million year to date.</p>
            <form
              className="grid gap-2 sm:grid-cols-4"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const employeeId = Number((form.elements.namedItem("employeeId") as HTMLInputElement).value);
                const kind = (form.elements.namedItem("kind") as HTMLSelectElement).value;
                const amount = Number((form.elements.namedItem("amount") as HTMLInputElement).value);
                setBusy(true);
                void api("/api/payroll/off-cycle", { method: "POST", body: JSON.stringify({ employeeId, kind, amount, flat22: kind === "bonus" }) })
                  .then(() => load())
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add that supplemental earning."))
                  .finally(() => setBusy(false));
              }}
            >
              <input className="min-h-11 rounded-2xl border border-line px-3 text-sm" name="employeeId" type="number" min={1} placeholder="Employee ID" required />
              <select className="min-h-11 rounded-2xl border border-line px-3 text-sm" name="kind" defaultValue="bonus">
                <option value="bonus">Bonus</option>
                <option value="commission">Commission</option>
                <option value="reimbursement">Reimbursement</option>
              </select>
              <input className="min-h-11 rounded-2xl border border-line px-3 text-sm" name="amount" type="number" min={0.01} step="0.01" placeholder="Amount" required />
              <Button type="submit" disabled={busy}>Add earning</Button>
            </form>
          </section>

          {data.warnings && data.warnings.length > 0 ? (
            <section className="mb-4 rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-2 font-medium">Payroll warnings and variance checks</h2>
              <ul className="grid gap-2 text-sm">
                {data.warnings.map((warning) => (
                  <li key={`${warning.employeeId}-${warning.detail}`}>
                    <a href={warning.href} className="text-pine">
                      {warning.employeeId ? `${warning.employeeName}: ${warning.detail}` : warning.detail}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <CheckPayrollPanel currentRunId={currentRun?.id ?? null} />

          <section className="mb-4 rounded-3xl border border-line bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium">Tax filing &amp; year-end worksheets</h2>
                <p className="text-xs text-muted">
                  Ready-to-file CSV worksheets for your CPA or EFTPS / state tax portals ({taxYear === "2026" ? "2026 SS cap $184,500" : "2027 SS cap $192,300"} · FUTA cap $7,000).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  Year
                  <input
                    className="w-20 rounded-full border border-line bg-white px-3 py-1.5 text-sm text-ink"
                    inputMode="numeric"
                    value={taxYear}
                    onChange={(event) => setTaxYear(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                  />
                </label>
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  Quarter
                  <select
                    className="rounded-full border border-line bg-white px-3 py-1.5 text-sm text-ink"
                    value={taxQuarter}
                    onChange={(event) => setTaxQuarter(Number(event.target.value) as 1 | 2 | 3 | 4)}
                  >
                    <option value={1}>Q1 (Jan–Mar)</option>
                    <option value={2}>Q2 (Apr–Jun)</option>
                    <option value={3}>Q3 (Jul–Sep)</option>
                    <option value={4}>Q4 (Oct–Dec)</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={`/api/year-end/form-941?year=${taxYear || end.slice(0, 4)}&quarter=${taxQuarter}&format=csv`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                Form 941 Q{taxQuarter} (CSV)
              </a>
              <a
                href={`/api/year-end/form-941?year=${taxYear || end.slice(0, 4)}&quarter=${taxQuarter}&format=pdf`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                Form 941 Q{taxQuarter} (PDF)
              </a>
              <a
                href={`/api/year-end/form-940?year=${taxYear || end.slice(0, 4)}&format=csv`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                Form 940 FUTA (CSV)
              </a>
              <a
                href={`/api/year-end/form-940?year=${taxYear || end.slice(0, 4)}&format=pdf`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                Form 940 (PDF)
              </a>
              <a
                href={`/api/payroll/export?year=${taxYear || end.slice(0, 4)}`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                W-2 Summary (CSV)
              </a>
              <a
                href={`/api/payroll/export?year=${taxYear || end.slice(0, 4)}&checklist=1`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                W-2 Readiness Checklist
              </a>
              <a
                href={`/api/year-end/1099-nec?year=${taxYear || end.slice(0, 4)}&format=csv`}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-medium"
              >
                <Download size={15} />
                1099-NEC Summary (CSV)
              </a>
              {currentRun ? (
                <a
                  href={`/paystubs/${currentRun.id}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm font-medium"
                >
                  Print all stubs
                </a>
              ) : null}
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="ghost" disabled={worksheetBusy} onClick={() => void previewWorksheet("941")}>
                Preview Form 941
              </Button>
              <Button variant="ghost" disabled={worksheetBusy} onClick={() => void previewWorksheet("940")}>
                Preview Form 940
              </Button>
              <Button variant="ghost" disabled={worksheetBusy} onClick={() => void previewWorksheet("1099")}>
                Preview 1099-NEC
              </Button>
            </div>
            <ContractorW9Status year={taxYear || end.slice(0, 4)} />

            {worksheetPreview ? (
              <div className="mt-3 rounded-2xl border border-line bg-paper p-3 text-sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="font-medium text-pine-deep">{worksheetPreview.title}</p>
                  <button
                    type="button"
                    className="text-xs text-muted underline"
                    onClick={() => setWorksheetPreview(null)}
                  >
                    Hide
                  </button>
                </div>
                <dl className="grid gap-1.5">
                  {worksheetPreview.lines.map((line) => (
                    <Row key={line.label} label={line.label} value={line.value} />
                  ))}
                </dl>
                <p className="mt-2 text-xs text-muted">{worksheetPreview.disclaimer}</p>
              </div>
            ) : null}
          </section>

          {data.exceptions.length > 0 ? (
            <section className="mb-4 rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-2 font-medium">Payroll exceptions</h2>
              <ul className="grid gap-2 text-sm">
                {data.exceptions.map((item) => (
                  <li key={item.timesheetId}>
                    {item.employeeName} · {formatDayLabel(item.workDate)}
                    <span className="block text-xs text-muted">{item.reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {data.stubs.length === 0 && data.exceptions.length === 0 ? (
            <section className="mb-4 rounded-3xl border border-line bg-card p-5 text-sm">
              <p className="font-medium text-pine-deep">No approved hours for this pay period yet</p>
              <p className="mt-1 text-muted">
                Record or approve employee hours on the Timesheets page first, then return here to run payroll.
              </p>
              <a
                href="/timesheets"
                className="mt-3 inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white"
              >
                Open Timesheets
              </a>
            </section>
          ) : null}

          <div className="mb-3 rounded-3xl border border-line bg-card p-3">
            <label className="relative block">
              <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted" />
              <input
                className={`${inputClass} pl-9`}
                placeholder="Search pay stubs or history by employee, role, department, date, or status"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
          </div>

          <div className="grid gap-3">
            {visibleStubs.map((row) => (
              <button
                key={row.employeeId}
                type="button"
                onClick={() => setStub(row)}
                className="rounded-3xl border border-line bg-card p-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">
                        <EmployeeNameButton employeeId={row.employeeId}>{row.employeeName}</EmployeeNameButton>
                      </p>
                      {row.workerType === "1099" ? <Badge tone="neutral">1099</Badge> : null}
                    </div>
                    <p className="text-xs text-muted">
                      {row.role} · {row.departmentName}
                    </p>
                  </div>
                  <p className="font-medium">{money(row.netPay)}</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <p>
                    <span className="block text-xs text-muted">Regular</span>
                    {hoursLabel(row.regularHours)}
                  </p>
                  <p>
                    <span className="block text-xs text-muted">Overtime</span>
                    {hoursLabel(row.overtimeHours)}
                  </p>
                  <p>
                    <span className="block text-xs text-muted">Tips</span>
                    {money(row.tips)}
                  </p>
                  <p>
                    <span className="block text-xs text-muted">Gross</span>
                    {money(row.grossPay)}
                  </p>
                </div>
              </button>
            ))}
          </div>

          <section className="mt-5 rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Payroll history</h2>
            {data.history.length === 0 ? (
              <p className="text-sm text-muted">No payroll has been run yet.</p>
            ) : (
              <ul className="grid gap-2">
                {visibleHistory.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-paper px-3 py-3 text-sm">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                      onClick={() => {
                        setFrequency(item.frequency);
                        setStart(item.start);
                        setEnd(item.end);
                      }}
                    >
                      <span>
                        {formatRange(item.start, item.end)}
                        <span className="block text-xs text-muted">
                          {payFrequencyLabel(item.frequency)} · Net {money(item.netTotal)}
                        </span>
                      </span>
                      <Badge tone={item.status === "paid" ? "good" : "warn"}>{item.status}</Badge>
                    </button>
                    <a
                      href={`/api/payroll/runs/${item.id}/journal`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep"
                    >
                      <FileSpreadsheet size={14} />
                      Journal CSV
                    </a>
                    {item.status !== "voided" ? (
                      <button
                        type="button"
                        onClick={() => void emailReportsToOwner(item.id)}
                        disabled={emailReportsBusy !== null}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep disabled:opacity-60"
                      >
                        <Mail size={14} />
                        {emailReportsBusy === item.id ? "Emailing…" : "Email Reports to Owner"}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <p className="text-sm text-muted">Loading payroll…</p>
      )}

      {achSettingsOpen ? <AchSettingsModal onClose={() => setAchSettingsOpen(false)} /> : null}

      {reviewOpen && data ? (
        <Modal title="Review payroll" onClose={() => setReviewOpen(false)}>
          <dl className="grid gap-2 text-sm">
            <Row label="Total gross" value={money(data.totals.grossTotal)} />
            <Row label="Employee taxes" value={money(data.totals.employeeTaxTotal ?? data.totals.withholdingTotal)} />
            <Row label="Employer taxes and match" value={money(data.totals.employerTaxTotal ?? 0)} />
            <Row label="Total cash needed" value={money(data.totals.cashNeeded ?? data.totals.netTotal)} />
          </dl>
          <label className="mt-4 flex items-start gap-3 text-sm leading-6">
            <input className="mt-1" type="checkbox" checked={certified} onChange={(event) => setCertified(event.target.checked)} />
            <span>
              <strong>Employer Payroll Certification & Approval.</strong> {PAYROLL_CERTIFICATION_TEXT}
            </span>
          </label>
          <div className="mt-3">
            <Field label={`Type ${access.name} to sign off`}>
              <input className={inputClass} value={signOffName} onChange={(event) => setSignOffName(event.target.value)} />
            </Field>
          </div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-copper">Employer Responsibility Notice</p>
          <p className="mt-1 text-xs leading-5 text-muted">{EMPLOYER_RESPONSIBILITY_NOTICE}</p>
          {data.warnings && data.warnings.length > 0 ? (
            <ul className="mt-3 grid max-h-28 gap-2 overflow-y-auto text-sm">
              {data.warnings.map((warning) => (
                <li key={`${warning.employeeId}-${warning.detail}`}>
                  <a href={warning.href} className="text-pine">
                    {warning.employeeName}: {warning.detail}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">No missing direct deposit, W-4, or geofence warnings.</p>
          )}
          <div className="mt-4 flex gap-2">
            <Button
              disabled={busy || !certified || signOffName.trim() === ""}
              onClick={() => {
                setReviewOpen(false);
                void runPayroll();
              }}
            >
              Finalize payroll
            </Button>
            <Button variant="secondary" onClick={() => setReviewOpen(false)}>
              Back
            </Button>
          </div>
        </Modal>
      ) : null}

      <div className="mt-6 space-y-6">
        <OffCyclePayrollPanel employees={staffOptions} />
        <TaxCalendarPanel />
        <LocationsTipCreditPanel />
      </div>

      {stub ? (
        <Modal title={stub.employeeName} onClose={() => setStub(null)}>
          <p className="text-sm text-muted">
            {stub.role} · {money(stub.payRate)}/hr · withholding {money(stub.withholding)}
          </p>
          <dl className="mt-4 grid gap-2 text-sm">
            <Row label="Regular pay" value={`${hoursLabel(stub.regularHours)} · ${money(stub.regularPay)}`} />
            <Row label="Overtime pay" value={`${hoursLabel(stub.overtimeHours)} · ${money(stub.overtimePay)}`} />
            <Row label="Tips" value={money(stub.tips)} />
            <Row label="Gross pay" value={money(stub.grossPay)} />
            <Row
              label="401(k) employee"
              value={`${(stub.retirementRate * 100).toFixed(0)}% · ${money(stub.retirementEmployee)}`}
            />
            <Row
              label="Company 401(k)"
              value={stub.retirementRate > 0 ? `3% · ${money(stub.retirementEmployer)}` : "No contribution, $0.00"}
            />
            <Row label="Federal withholding" value={money(stub.federalWithholding ?? 0)} />
            <Row label="State withholding" value={money(stub.stateWithholding ?? 0)} />
            <Row label="Social Security" value={money(stub.socialSecurity ?? 0)} />
            <Row label="Medicare" value={money(stub.medicare ?? 0)} />
            <Row label="Total withholding" value={money(stub.withholding)} />
            <Row label="Net pay" value={money(stub.netPay)} />
          </dl>
        </Modal>
      ) : null}
    </div>
  );
}

function StatusBadge({ status }: { status: PayrollResponse["status"] }) {
  if (status === "paid") return <Badge tone="good">Paid</Badge>;
  if (status === "processed") return <Badge tone="pine">Processed</Badge>;
  return <Badge tone="warn">Preview</Badge>;
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

type AchSettings = { companyName: string; ein: string; bankRouting: string; bankName: string };

function AchSettingsModal({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<AchSettings | null>(null);
  const [ein, setEin] = useState("");
  const [bankRouting, setBankRouting] = useState("");
  const [bankName, setBankName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AchSettings>("/api/payroll/ach-settings")
      .then((result) => {
        setSettings(result);
        setEin(result.ein);
        setBankRouting(result.bankRouting);
        setBankName(result.bankName);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load bank ACH settings."));
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/api/payroll/ach-settings", {
        method: "PUT",
        body: JSON.stringify({ ein, bankRouting, bankName }),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save bank ACH settings.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass = "mt-1 min-h-11 w-full rounded-2xl border border-line bg-card px-3 text-sm";
  return (
    <Modal title="Bank ACH settings" onClose={onClose}>
      <p className="text-sm text-muted">
        Your bank uses these details to identify {settings?.companyName ?? "your company"} as the sender of the NACHA
        direct deposit file. Your bank can tell you the exact company ID format it expects.
      </p>
      <ErrorBanner message={error} />
      <label className="mt-3 block text-sm">
        Company EIN
        <input className={inputClass} value={ein} onChange={(e) => setEin(e.target.value)} inputMode="numeric" placeholder="12-3456789" />
      </label>
      <label className="mt-3 block text-sm">
        Your bank&apos;s routing number
        <input
          className={inputClass}
          value={bankRouting}
          onChange={(e) => setBankRouting(e.target.value)}
          inputMode="numeric"
          maxLength={9}
          placeholder="9 digits"
        />
      </label>
      <label className="mt-3 block text-sm">
        Your bank&apos;s name (optional)
        <input className={inputClass} value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={23} />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={busy || !settings}>
          Save
        </Button>
      </div>
    </Modal>
  );
}

function DepositRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
