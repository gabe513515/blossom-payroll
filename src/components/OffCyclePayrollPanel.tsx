"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";
import { businessToday } from "@/lib/dates";
import { resolveTaxYear } from "@/lib/tax-year";

type EmployeeOption = {
  id: number;
  firstName: string;
  lastName: string;
  role: string;
  departmentName: string;
  workerType?: string;
};

type OffCycleRunSummary = {
  id: number;
  runKind: string;
  payDate: string;
  taxYear: number;
  withholdingMethod: string;
  reason: string;
  status: string;
  grossTotal: number;
  netTotal: number;
  employeeCount: number;
};

type PreviewStub = {
  employeeId: number;
  employeeName: string;
  grossPay: number;
  federalWithholding: number;
  stateWithholding: number;
  socialSecurity: number;
  medicare: number;
  additionalMedicare: number;
  withholding: number;
  netPay: number;
  appliedSupplementalRate: number | null;
};

const KIND_LABELS: Record<string, string> = {
  bonus: "Bonus Run",
  commission: "Commission Run",
  final_paycheck: "Final Paycheck",
  correction: "Correction Run",
};

const money = (n: number) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function OffCyclePayrollPanel({ employees }: { employees: EmployeeOption[] }) {
  const [kind, setKind] = useState<"bonus" | "commission" | "final_paycheck" | "correction">("bonus");
  const [payDate, setPayDate] = useState(() => businessToday());
  const [withholdingMethod, setWithholdingMethod] = useState<"flat_22" | "standard">("flat_22");
  const [reason, setReason] = useState("");
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [preview, setPreview] = useState<{ taxYear: number; grossTotal: number; netTotal: number; stubs: PreviewStub[] } | null>(null);
  const [runs, setRuns] = useState<OffCycleRunSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const resolvedYear = resolveTaxYear(payDate);

  const loadRuns = useCallback(async () => {
    try {
      const res = await api<{ runs: OffCycleRunSummary[] }>("/api/payroll/off-cycle/run");
      setRuns(res.runs ?? []);
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  function selectedItems() {
    return Object.entries(amounts)
      .map(([idStr, amtStr]) => ({
        employeeId: Number(idStr),
        amount: Number(amtStr),
        note: notes[Number(idStr)] ?? "",
      }))
      .filter((item) => Number.isFinite(item.amount) && item.amount > 0);
  }

  async function runPreview() {
    const items = selectedItems();
    if (items.length === 0) {
      setError("Enter a dollar amount for at least one employee.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{ preview: { taxYear: number; grossTotal: number; netTotal: number; stubs: PreviewStub[] } }>(
        "/api/payroll/off-cycle/run",
        {
          method: "POST",
          body: JSON.stringify({ preview: true, kind, payDate, withholdingMethod, reason, items }),
        },
      );
      setPreview(res.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview off-cycle payroll.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRun() {
    const items = selectedItems();
    if (items.length === 0) {
      setError("Enter a dollar amount for at least one employee.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api<{
        runId: number;
        taxYear: number;
        grossTotal: number;
        netTotal: number;
        ownerEmailStatus: string;
      }>("/api/payroll/off-cycle/run", {
        method: "POST",
        body: JSON.stringify({ kind, payDate, withholdingMethod, reason, items }),
      });
      setAmounts({});
      setNotes({});
      setReason("");
      setPreview(null);
      setMessage(
        `Off-cycle ${KIND_LABELS[kind] ?? kind} #${res.runId} completed for tax year ${res.taxYear} (Gross ${money(res.grossTotal)}, Net ${money(res.netTotal)}).${res.ownerEmailStatus === "sent" ? " Owner report bundle emailed." : ""}`,
      );
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run off-cycle payroll.");
    } finally {
      setBusy(false);
    }
  }

  async function resendOwnerReports(runId: number) {
    setEmailBusy(runId);
    setError("");
    try {
      const res = await api<{ recipient: string; attachments: string[] }>(`/api/payroll/runs/${runId}/email-reports`, {
        method: "POST",
      });
      setMessage(`Emailed ${res.attachments.length} payroll reports for off-cycle run #${runId} to ${res.recipient}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not email reports.");
    } finally {
      setEmailBusy(null);
    }
  }

  const inputCls = "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-sm text-pine-deep";

  return (
    <section id="off-cycle-runs" className="rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-pine">Off-Cycle Payroll</p>
          <h2 className="mt-0.5 font-display text-xl text-pine-deep sm:text-2xl">
            Bonus, Commission, Final Paycheck &amp; Correction Runs
          </h2>
          <p className="mt-1 text-sm text-muted">
            Pay selected employees outside your regular pay period with custom pay dates, 22% supplemental flat-rate (37% over $1M) or standard W-4 withholding, pay stubs, NACHA .ach export, and automatic owner report emails.
          </p>
        </div>
        <span className="rounded-full bg-paper px-3 py-1 text-xs font-semibold text-pine-deep">
          Resolved Tax Year: {resolvedYear}
        </span>
      </div>

      <ErrorBanner message={error} />
      {message ? (
        <div className="mt-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          {message}
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs font-medium text-muted">
          Run Type
          <select
            className={inputCls}
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            <option value="bonus">Bonus</option>
            <option value="commission">Commission</option>
            <option value="final_paycheck">Final Paycheck</option>
            <option value="correction">Correction</option>
          </select>
        </label>

        <label className="block text-xs font-medium text-muted">
          Custom Pay Date (picks tax year)
          <input
            type="date"
            className={inputCls}
            value={payDate}
            onChange={(e) => setPayDate(e.target.value)}
          />
        </label>

        <label className="block text-xs font-medium text-muted">
          Federal Withholding Method
          <select
            className={inputCls}
            value={withholdingMethod}
            onChange={(e) => setWithholdingMethod(e.target.value as typeof withholdingMethod)}
          >
            <option value="flat_22">22% Supplemental Flat (37% &gt; $1M)</option>
            <option value="standard">Standard W-4 Withholding</option>
          </select>
        </label>

        <label className="block text-xs font-medium text-muted">
          Run Reason / Memo
          <input
            type="text"
            className={inputCls}
            placeholder="Q1 bonus, final payout..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={240}
          />
        </label>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          Select Employees &amp; Enter Amounts
        </p>
        <div className="mt-2 grid gap-2">
          {employees.map((emp) => (
            <div
              key={emp.id}
              className="grid gap-2 rounded-2xl border border-line/80 bg-paper p-3 sm:grid-cols-[1fr_150px_1fr] sm:items-center"
            >
              <div>
                <p className="text-sm font-semibold text-pine-deep">
                  {emp.firstName} {emp.lastName}
                  {emp.workerType === "1099" ? (
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-muted">1099</span>
                  ) : null}
                </p>
                <p className="text-xs text-muted">{emp.role} · {emp.departmentName}</p>
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="Amount ($)"
                aria-label={`Off-cycle amount for ${emp.firstName} ${emp.lastName}`}
                className="min-h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-pine-deep"
                value={amounts[emp.id] ?? ""}
                onChange={(e) => setAmounts((prev) => ({ ...prev, [emp.id]: e.target.value }))}
              />
              <input
                type="text"
                placeholder="Optional note on pay stub"
                className="min-h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-pine-deep"
                value={notes[emp.id] ?? ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [emp.id]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void runPreview()} disabled={busy}>
          Preview Taxes &amp; Net Pay
        </Button>
        <Button onClick={() => void submitRun()} disabled={busy}>
          {busy ? "Processing..." : "Run Off-Cycle Payroll"}
        </Button>
      </div>

      {preview ? (
        <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-pine-deep">
              Preview (Tax Year {preview.taxYear}) — Gross {money(preview.grossTotal)} · Net {money(preview.netTotal)}
            </p>
          </div>
          <div className="mt-3 grid gap-2">
            {preview.stubs.map((s) => (
              <div key={s.employeeId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs sm:text-sm">
                <span className="font-semibold text-pine-deep">{s.employeeName}</span>
                <span className="text-muted">
                  Gross {money(s.grossPay)} · Fed {money(s.federalWithholding)} · State {money(s.stateWithholding)} · FICA {money(s.socialSecurity + s.medicare + s.additionalMedicare)}
                </span>
                <span className="font-semibold text-pine-deep">Net {money(s.netPay)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {runs.length > 0 ? (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="text-sm font-semibold text-pine-deep">Recent Off-Cycle Runs</h3>
          <div className="mt-2 grid gap-2">
            {runs.map((run) => (
              <div
                key={run.id}
                className="flex flex-col gap-2 rounded-2xl border border-line/80 bg-paper p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-pine-deep">
                    #{run.id} · {KIND_LABELS[run.runKind] ?? run.runKind} · Pay Date {run.payDate}
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-pine">
                      {run.taxYear}
                    </span>
                  </p>
                  <p className="text-xs text-muted">
                    {run.employeeCount} worker{run.employeeCount === 1 ? "" : "s"} · Gross {money(run.grossTotal)} · Net {money(run.netTotal)}
                    {run.reason ? ` · ${run.reason}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/paystubs/${run.id}`}
                    className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-pine-deep hover:bg-blue-50"
                  >
                    Pay Stubs
                  </a>
                  <a
                    href={`/api/payroll/runs/${run.id}/nacha`}
                    className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-pine-deep hover:bg-blue-50"
                  >
                    NACHA .ach
                  </a>
                  <button
                    type="button"
                    onClick={() => void resendOwnerReports(run.id)}
                    disabled={emailBusy === run.id}
                    className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-pine hover:bg-blue-50 disabled:opacity-50"
                  >
                    {emailBusy === run.id ? "Sending..." : "Email Reports"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
