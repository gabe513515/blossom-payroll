"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { api, hoursLabel, money } from "@/lib/api";
import { addDays, businessToday, formatDayLabel, formatRange, payPeriodFor } from "@/lib/dates";
import type { PayFrequency, PayStub, PayrollException } from "@/lib/types";
import { ManagerOnly, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Modal, PageHeader } from "@/components/ui";

type PayrollResponse = {
  start: string;
  end: string;
  frequency: PayFrequency;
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
    netTotal: number;
  };
  history: {
    id: number;
    start: string;
    end: string;
    frequency: PayFrequency;
    status: string;
    grossTotal: number;
    netTotal: number;
  }[];
};

export default function PayrollPage() {
  const access = useAccess();
  if (access.level !== "manager") return <ManagerOnly>{null}</ManagerOnly>;
  return <PayrollRegister />;
}

function PayrollRegister() {
  const closed = payPeriodFor(addDays(businessToday(), -14));
  const yesterday = addDays(businessToday(), -1);
  const [frequency, setFrequency] = useState<PayFrequency>("biweekly");
  const [start, setStart] = useState(closed.start);
  const [end, setEnd] = useState(closed.end);
  const [data, setData] = useState<PayrollResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stub, setStub] = useState<PayStub | null>(null);

  async function load(nextStart = start, nextEnd = end, nextFrequency = frequency) {
    try {
      const result = await api<PayrollResponse>(
        `/api/payroll?start=${nextStart}&end=${nextEnd}&frequency=${nextFrequency}`,
      );
      setData(result);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load payroll.");
    }
  }

  useEffect(() => {
    void load(start, end, frequency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end, frequency]);

  function chooseFrequency(next: PayFrequency) {
    setFrequency(next);
    if (next === "daily") {
      setStart(yesterday);
      setEnd(yesterday);
      return;
    }
    setStart(closed.start);
    setEnd(closed.end);
  }

  function shiftPeriod(direction: number) {
    const step = frequency === "daily" ? 1 : 14;
    const nextStart = addDays(start, direction * step);
    setStart(nextStart);
    setEnd(frequency === "daily" ? nextStart : addDays(nextStart, 13));
  }

  async function runPayroll() {
    setBusy(true);
    try {
      await api("/api/payroll/run", { method: "POST", body: JSON.stringify({ start, end, frequency }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run payroll.");
    } finally {
      setBusy(false);
    }
  }

  async function markPaid() {
    setBusy(true);
    try {
      await api("/api/payroll/pay", { method: "POST", body: JSON.stringify({ start, end }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark payroll paid.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Payroll"
        title="Pay register"
        description="Pay biweekly or daily. Approved hours become gross pay, with overtime over 40 hours in a week at 1.5×, plus tips. Withholding and the 401(k) come off each stub."
        actions={
          <a href={`/api/payroll/export?start=${start}&end=${end}&frequency=${frequency}`}>
            <Button variant="secondary">
              <Download size={16} />
              Export CSV
            </Button>
          </a>
        }
      />
      <ErrorBanner message={error} />

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => chooseFrequency("biweekly")}
          className={`min-h-11 rounded-full px-4 text-sm ${frequency === "biweekly" ? "bg-pine text-white" : "border border-line bg-card"}`}
        >
          Biweekly
        </button>
        <button
          type="button"
          onClick={() => chooseFrequency("daily")}
          className={`min-h-11 rounded-full px-4 text-sm ${frequency === "daily" ? "bg-pine text-white" : "border border-line bg-card"}`}
        >
          Daily pay
        </button>
      </div>
      <p className="mb-4 text-sm text-muted">
        {frequency === "daily"
          ? "Daily pay covers one closed day for staff on the daily schedule. Deposit lands the next day. Overtime still counts hours already worked that week."
          : "Biweekly pay covers staff on the two-week schedule. Daily-pay staff are paid on the daily register, and a day already paid is not paid again."}
      </p>

      <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-line bg-card px-3 py-3">
        <Button variant="secondary" onClick={() => shiftPeriod(-1)} aria-label={frequency === "daily" ? "Previous day" : "Previous pay period"}>
          <ChevronLeft size={16} />
        </Button>
        <div className="text-center">
          <p className="font-medium">{formatRange(start, end)}</p>
          <p className="text-xs text-muted">Payday {data ? formatDayLabel(data.payday) : "—"}</p>
        </div>
        <Button variant="secondary" onClick={() => shiftPeriod(1)} aria-label={frequency === "daily" ? "Next day" : "Next pay period"}>
          <ChevronRight size={16} />
        </Button>
      </div>

      {data ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            {data.canRun ? (
              <Button onClick={() => void runPayroll()} disabled={busy}>
                Run payroll
              </Button>
            ) : null}
            {data.canMarkPaid ? (
              <Button onClick={() => void markPaid()} disabled={busy}>
                Mark paid
              </Button>
            ) : null}
            {!data.canRun && data.status === "preview" ? (
              <p className="text-sm text-muted">
                {data.end >= businessToday()
                  ? frequency === "daily"
                    ? "This day is still open. Preview the register now and run daily pay after the day closes."
                    : "This period is still open. Preview the register now and run payroll after it closes."
                  : "Resolve every pending or flagged timesheet before running payroll."}
              </p>
            ) : null}
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Gross pay" value={money(data.totals.grossTotal)} hint={`${data.totals.employees} pay stubs`} />
            <Kpi label="Net pay" value={money(data.totals.netTotal)} hint={`Withheld ${money(data.totals.withholdingTotal)}`} />
            <Kpi label="Overtime" value={hoursLabel(data.totals.overtimeHours)} hint={`Regular ${hoursLabel(data.totals.regularHours)}`} />
            <Kpi label="Tips" value={money(data.totals.tips)} hint="Included in gross pay" />
          </div>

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

          <div className="grid gap-3">
            {data.stubs.map((row) => (
              <button
                key={row.employeeId}
                type="button"
                onClick={() => setStub(row)}
                className="rounded-3xl border border-line bg-card p-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{row.employeeName}</p>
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
                {data.history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-paper px-3 py-3 text-left text-sm"
                      onClick={() => {
                        setFrequency(item.frequency);
                        setStart(item.start);
                        setEnd(item.end);
                      }}
                    >
                      <span>
                        {formatRange(item.start, item.end)}
                        <span className="block text-xs text-muted">
                          {item.frequency === "daily" ? "Daily" : "Biweekly"} · Net {money(item.netTotal)}
                        </span>
                      </span>
                      <Badge tone={item.status === "paid" ? "good" : "warn"}>{item.status}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <p className="text-sm text-muted">Loading payroll…</p>
      )}

      {stub ? (
        <Modal title={stub.employeeName} onClose={() => setStub(null)}>
          <p className="text-sm text-muted">
            {stub.role} · {money(stub.payRate)}/hr · withholding {(stub.withholdingRate * 100).toFixed(1)}%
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
              label="Blossom 401(k)"
              value={stub.retirementRate > 0 ? `3% · ${money(stub.retirementEmployer)}` : "No contribution, $0.00"}
            />
            <Row label="Withholding" value={money(stub.withholding)} />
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
