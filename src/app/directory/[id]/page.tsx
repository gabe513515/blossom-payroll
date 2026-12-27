"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, hoursLabel, money } from "@/lib/api";
import { businessToday, formatRange } from "@/lib/dates";
import { TEXAS_FINAL_PAY_NOTICE } from "@/lib/legal-disclosures";
import { finalPayDeadline, type FinalPayDeadline } from "@/lib/termination";
import { asPayFrequency } from "@/lib/pay-schedule";
import type { TerminationType } from "@/lib/types";
import { payFrequencyLabel } from "@/lib/pay-schedule";
import type { Employee, OnboardingTask } from "@/lib/types";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
import { MaskedMoney, PayRevealToggle } from "@/components/MaskedMoney";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { VerificationPanel } from "@/components/VerificationPanel";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

function formatConsentDate(value: string): string {
  const trimmed = value.trim();
  const normalized = /[zZ]|[+-]\d\d(:?\d\d)?$/.test(trimmed) ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }) + " CT";
}

type RecordResponse = {
  employee: Employee;
  benefits: { benefitId: number; name: string; category: string; summary: string; status: string }[];
  onboarding: OnboardingTask[];
  stubs: {
    start: string;
    end: string;
    status: string;
    regularHours: number;
    overtimeHours: number;
    grossPay: number;
    tips: number;
    withholding: number;
    retirementEmployee: number;
    retirementEmployer: number;
    netPay: number;
  }[];
  finalPay?: FinalPayDeadline | null;
  w2: {
    year: number;
    employerName: string;
    employerAddress: string;
    wages: number;
    withheld: number;
    tips: number;
    deferrals: number;
    employerRetirement: number;
    periods: number;
  };
};

export default function EmployeeRecordPage() {
  const access = useAccess();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<RecordResponse | null>(null);
  const [error, setError] = useState("");
  const [payVisible, setPayVisible] = useState(false);
  const [stubIndex, setStubIndex] = useState(0);
  const [routing, setRouting] = useState("");
  const [account, setAccount] = useState("");
  const [accountType, setAccountType] = useState<"checking" | "savings">("checking");
  const [depositNote, setDepositNote] = useState("");
  const [rehireBusy, setRehireBusy] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  const [termDate, setTermDate] = useState(businessToday());
  const [termType, setTermType] = useState<TerminationType>("voluntary");
  const [termReason, setTermReason] = useState("");
  const [termFinalPay, setTermFinalPay] = useState(true);
  const [termSendEmail, setTermSendEmail] = useState(true);
  const [termBusy, setTermBusy] = useState(false);
  const [termNotice, setTermNotice] = useState("");
  const [schedule, setSchedule] = useState<{ frequency: "weekly" | "biweekly" | "semimonthly" | "monthly"; offset: number }>({ frequency: "biweekly", offset: 5 });

  useEffect(() => {
    api<{ paySchedule?: string; paydayOffsetDays?: number }>("/api/company")
      .then((company) => setSchedule({ frequency: asPayFrequency(company.paySchedule), offset: Number(company.paydayOffsetDays ?? 5) }))
      .catch(() => undefined);
  }, []);

  async function reloadRecord() {
    const refreshed = await api<RecordResponse>(`/api/employees/${params.id}/record`);
    setData(refreshed);
  }

  async function submitTermination() {
    if (!data) return;
    setTermBusy(true);
    try {
      const result = await api<{ removedFutureShifts?: number; emailSent?: boolean; emailDetail?: string }>(
        `/api/employees/${data.employee.id}/terminate`,
        {
          method: "POST",
          body: JSON.stringify({
            terminatedAt: termDate,
            terminationType: termType,
            terminationReason: termReason,
            includeInFinalPay: termFinalPay,
            sendTerminationEmail: termSendEmail,
          }),
        },
      );
      await reloadRecord();
      setTermOpen(false);
      setError("");
      setTermNotice(
        `${data.employee.firstName} ${data.employee.lastName} was terminated effective ${termDate}.` +
          ((result.removedFutureShifts ?? 0) > 0 ? ` ${result.removedFutureShifts} future shift(s) removed.` : "") +
          (!termSendEmail
            ? " Termination notice email was not sent (turned off)."
            : result.emailSent
              ? " Termination notice email sent."
              : ` Termination notice email was not delivered${result.emailDetail ? ` (${result.emailDetail})` : ""}.`),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not terminate this employee.");
    } finally {
      setTermBusy(false);
    }
  }
  const [empWorkerType, setEmpWorkerType] = useState<"w2" | "1099">("w2");
  const [priorYtdYear, setPriorYtdYear] = useState("");
  const [priorYtdGross, setPriorYtdGross] = useState("0");
  const [priorYtdSsWages, setPriorYtdSsWages] = useState("0");
  const [priorYtdFutaWages, setPriorYtdFutaWages] = useState("0");
  const [priorYtdFedWithholding, setPriorYtdFedWithholding] = useState("0");
  const [priorYtdStateWithholding, setPriorYtdStateWithholding] = useState("0");
  const [priorYtdNote, setPriorYtdNote] = useState("");
  const [priorYtdBusy, setPriorYtdBusy] = useState(false);
  const payroll = access.role === "admin" || access.role === "specialist";
  const [progress, setProgress] = useState<{ percent: number; completed: number; total: number } | null>(null);

  useEffect(() => {
    api<RecordResponse>(`/api/employees/${params.id}/record`)
      .then((result) => {
        setData(result);
        setRouting(result.employee.bankRouting ?? "");
        setAccount(result.employee.bankAccount ?? "");
        setAccountType(result.employee.bankAccountType ?? "checking");
        setEmpWorkerType(result.employee.workerType === "1099" ? "1099" : "w2");
        setPriorYtdYear(result.employee.priorYtdYear ? String(result.employee.priorYtdYear) : String(result.w2.year));
        setPriorYtdGross(String(result.employee.priorYtdGross ?? 0));
        setPriorYtdSsWages(String(result.employee.priorYtdSsWages ?? 0));
        setPriorYtdFutaWages(String(result.employee.priorYtdFutaWages ?? 0));
        setPriorYtdFedWithholding(String(result.employee.priorYtdFedWithholding ?? 0));
        setPriorYtdStateWithholding(String(result.employee.priorYtdStateWithholding ?? 0));
        setError("");
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load this record."));
    api<{ progress: Array<{ employeeId: number; percent: number; completed: number; total: number }> }>("/api/onboarding-progress")
      .then((result) => {
        const row = result.progress.find((item) => item.employeeId === Number(params.id));
        setProgress(row ?? null);
      })
      .catch(() => setProgress(null));
  }, [params.id]);

  const stub = data?.stubs[stubIndex];

  return (
    <div>
      <PageHeader
        eyebrow="Employee record"
        title={data ? `${data.employee.firstName} ${data.employee.lastName}` : "Employee record"}
        description="Benefits, 401(k), pay stubs, and year-end totals for this person."
        actions={
          <div className="flex flex-wrap gap-2">
            <PayRevealToggle visible={payVisible} onToggle={() => setPayVisible((open) => !open)} />
            {data ? (
              <EmployeeNameButton employeeId={data.employee.id} className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm text-white no-underline hover:no-underline">
                Pay breakdown
              </EmployeeNameButton>
            ) : null}
            {data && canManageHiring(access) ? (
              <Link
                href={`/corrective-actions?employeeId=${data.employee.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm"
              >
                Write-up
              </Link>
            ) : null}
            <Link href={payroll ? "/directory" : "/"} className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm">
              {payroll ? "Back to directory" : "Back home"}
            </Link>
          </div>
        }
      />
      <ErrorBanner message={error} />
      {data ? (
        <div className="grid gap-4">
          {data.employee.status === "terminated" || data.employee.status === "inactive" ? (
            <section className="rounded-3xl border border-red-200 bg-red-50/60 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={data.employee.status === "terminated" ? "bad" : "neutral"}>
                      {data.employee.status === "terminated" ? "Terminated" : "Inactive"}
                    </Badge>
                    {data.employee.terminatedAt ? <span className="text-muted">Effective {data.employee.terminatedAt}</span> : null}
                    {data.employee.terminationType ? <span className="text-muted">({data.employee.terminationType})</span> : null}
                  </div>
                  {data.employee.terminationReason ? <p className="mt-2 text-ink">{data.employee.terminationReason}</p> : null}
                  <p className="mt-1 text-xs text-muted">
                    {data.employee.includeInFinalPay
                      ? "Included in the next payroll run for final pay. Historical pay stubs and year-end records stay preserved."
                      : "Excluded from regular payroll runs, clock-in, and new shifts. All historical pay stubs and tax summaries stay preserved."}
                  </p>
                  {data.employee.status === "terminated" && payroll ? (
                    <p className="mt-2 text-xs leading-5 text-ink">{TEXAS_FINAL_PAY_NOTICE}</p>
                  ) : null}
                </div>
                {payroll ? (
                  <Button
                    variant="secondary"
                    disabled={rehireBusy}
                    onClick={() => {
                      setRehireBusy(true);
                      void api<{ employee: Employee }>(`/api/employees/${data.employee.id}/rehire`, {
                        method: "POST",
                        body: JSON.stringify({}),
                      })
                        .then((res) => {
                          setData((prev) => (prev ? { ...prev, employee: res.employee } : prev));
                          setError("");
                        })
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not rehire this employee."))
                        .finally(() => setRehireBusy(false));
                    }}
                  >
                    {rehireBusy ? "Reactivating…" : "Rehire / Reactivate"}
                  </Button>
                ) : null}
              </div>
            </section>
          ) : null}

          {termNotice ? <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep" role="status">{termNotice}</p> : null}
          {data.finalPay ? (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-ink">
              <strong>Final pay deadline{data.finalPay.estimated ? " (estimated)" : ""}:</strong>{" "}
              {data.finalPay.deadline ?? "Record the separation type to calculate."}
              <span className="block text-xs text-muted">{data.finalPay.rule}</span>
            </p>
          ) : null}
          {payroll && data.employee.status !== "terminated" && data.employee.status !== "inactive" && access.employeeId !== data.employee.id ? (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-card p-4">
              <div>
                <p className="font-medium text-ink">Employment status</p>
                <p className="text-xs text-muted">End this person&apos;s employment, revoke access, and optionally email a termination notice.</p>
              </div>
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-full border border-red-200 bg-white px-4 text-sm font-medium text-red-700"
                onClick={() => {
                  setTermDate(businessToday());
                  setTermType("voluntary");
                  setTermReason("");
                  setTermFinalPay(true);
                  setTermSendEmail(true);
                  setTermOpen(true);
                }}
              >
                Terminate Employee
              </button>
            </section>
          ) : null}
          {termOpen ? (
            <Modal title={`Terminate ${data.employee.firstName} ${data.employee.lastName}`} onClose={() => setTermOpen(false)}>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitTermination();
                }}
              >
                <Field label="Separation type">
                  <select className={inputClass} value={termType} onChange={(event) => setTermType(event.target.value as TerminationType)}>
                    <option value="involuntary">Involuntary (terminated / laid off)</option>
                    <option value="voluntary">Voluntary (resigned)</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="Termination effective date">
                  <input className={inputClass} type="date" required value={termDate} onChange={(event) => setTermDate(event.target.value)} />
                </Field>
                <Field label="Reason / notes">
                  <textarea className={inputClass} rows={3} maxLength={500} value={termReason} onChange={(event) => setTermReason(event.target.value)} placeholder="Included in the termination notice email" />
                </Field>
                {(() => {
                  const deadline = finalPayDeadline({
                    state: data.employee.taxState || "TX",
                    separation: termType === "voluntary" || termType === "involuntary" ? termType : "other",
                    separationDate: termDate || businessToday(),
                    payFrequency: schedule.frequency,
                    paydayOffsetDays: schedule.offset,
                  });
                  return (
                    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-ink">
                      <strong>Texas Payday Law final pay deadline{deadline.estimated ? " (estimated)" : ""}:</strong>{" "}
                      {deadline.deadline ?? "Choose involuntary or voluntary."}
                      <span className="block text-xs text-muted">{deadline.rule}</span>
                    </p>
                  );
                })()}
                <p className="text-sm leading-6 text-muted">
                  Confirming immediately signs this person out, turns off portal changes (pay records stay view-only), blocks Time Clock punches and POS access, and removes future scheduled shifts after the termination date. Pay stubs, W-2 wage summaries, and audit records are kept for at least 4 years (IRS 26 CFR § 31.6001-1).
                </p>
                <label className="flex items-start gap-2.5 rounded-2xl bg-paper px-3 py-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={termFinalPay} onChange={(event) => setTermFinalPay(event.target.checked)} />
                  <span>Include in next payroll run for final pay</span>
                </label>
                <label className="flex items-start gap-2.5 rounded-2xl bg-paper px-3 py-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={termSendEmail} onChange={(event) => setTermSendEmail(event.target.checked)} />
                  <span>
                    <span className="block font-medium text-ink">Email a termination notice to this employee</span>
                    <span className="block text-xs text-muted">{data.employee.email ? `Sends to ${data.employee.email}` : "No email address is on file."}</span>
                  </span>
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="submit" disabled={termBusy}>{termBusy ? "Terminating…" : "Confirm termination"}</Button>
                  <Button type="button" variant="secondary" onClick={() => setTermOpen(false)}>Cancel</Button>
                </div>
              </form>
            </Modal>
          ) : null}

          <section className="rounded-3xl border border-line bg-card p-4">
            <p className="text-sm text-muted">
              {data.employee.role} · {data.employee.departmentName} · <MaskedMoney value={data.employee.payRate} visible={payVisible} suffix="/hr" />
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span>Worker classification:</span>
              <Badge tone={data.employee.workerType === "1099" ? "neutral" : "pine"}>
                {data.employee.workerType === "1099" ? "1099 Contractor" : "W-2 Employee"}
              </Badge>
            </div>
            <p className="mt-2 text-sm">
              Pay schedule: {payFrequencyLabel(data.employee.payFrequency)}
            </p>
            <p className="mt-2 text-sm">
              Access: {data.employee.appRole === "manager" ? "Manager" : "Employee"}
            </p>
            <p className="mt-2 text-sm">
              Direct deposit: {data.employee.bankAccountLast4 ? `Account ending ${data.employee.bankAccountLast4}` : "Not on file"}
            </p>
            {payroll && data.employee.bankAccountLast4 ? (
              <p className="mt-1 text-xs text-muted">
                {data.employee.achAuthorizedAt
                  ? `ACH direct deposit authorized by employee on ${formatConsentDate(data.employee.achAuthorizedAt)}${data.employee.achAuthorizedVersion ? ` (authorization ${data.employee.achAuthorizedVersion})` : ""}`
                  : "No electronic ACH authorization on record. Keep the employee's signed paper authorization on file."}
              </p>
            ) : null}
            <p className="mt-2 text-sm">
              401(k):{" "}
              {data.employee.retirementRate > 0
                ? `${(data.employee.retirementRate * 100).toFixed(0)}% employee contribution, plus company 3%`
                : "No contribution, so the company adds 0%"}
            </p>
          </section>

          {payroll || access.employeeId === data.employee.id ? (
            <form
              className="grid gap-3 rounded-3xl border border-line bg-card p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void api("/api/deposit", {
                  method: "PATCH",
                  body: JSON.stringify({
                    employeeId: data.employee.id,
                    bankRouting: routing,
                    bankAccount: account,
                    bankAccountType: accountType,
                  }),
                })
                  .then(() => {
                    setDepositNote("Direct deposit saved.");
                    setError("");
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save direct deposit."));
              }}
            >
              <h2 className="font-medium">Direct deposit</h2>
              <p className="text-sm text-muted">Saved numbers are shown masked. Enter the full routing and account numbers to replace them.</p>
              <Field label="Routing number">
                <input className={inputClass} inputMode="numeric" value={routing} onChange={(event) => setRouting(event.target.value)} placeholder="9 digits" />
              </Field>
              <Field label="Account number">
                <input className={inputClass} inputMode="numeric" value={account} onChange={(event) => setAccount(event.target.value)} placeholder="Full account number" />
              </Field>
              <Field label="Account type">
                <select
                  className={inputClass}
                  value={accountType}
                  onChange={(event) => setAccountType(event.target.value === "savings" ? "savings" : "checking")}
                >
                  <option value="checking">Checking</option>
                  <option value="savings">Savings</option>
                </select>
              </Field>
              {depositNote ? <p className="text-sm text-muted">{depositNote}</p> : null}
              <Button type="submit">Save direct deposit</Button>
            </form>
          ) : null}

          {payroll ? (
            <form
              className="grid gap-3 rounded-3xl border border-line bg-card p-4"
              onSubmit={(event) => {
                event.preventDefault();
                setPriorYtdBusy(true);
                setPriorYtdNote("");
                void api<{ employee: Employee }>(`/api/employees/${data.employee.id}/prior-ytd`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    workerType: empWorkerType,
                    priorYtdYear: priorYtdYear.trim() ? Number(priorYtdYear) : null,
                    priorYtdGross: Number(priorYtdGross || 0),
                    priorYtdSsWages: Number(priorYtdSsWages || 0),
                    priorYtdFutaWages: Number(priorYtdFutaWages || 0),
                    priorYtdFedWithholding: Number(priorYtdFedWithholding || 0),
                    priorYtdStateWithholding: Number(priorYtdStateWithholding || 0),
                  }),
                })
                  .then(() => api<RecordResponse>(`/api/employees/${params.id}/record`))
                  .then((refreshed) => {
                    setData(refreshed);
                    setPriorYtdNote("Prior YTD and worker classification saved.");
                    setError("");
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save prior YTD."))
                  .finally(() => setPriorYtdBusy(false));
              }}
            >
              <h2 className="font-medium">Prior YTD (Switching Mid-Year) &amp; Worker Type</h2>
              <p className="text-sm text-muted">
                Switching from another payroll provider mid-year? Enter prior-provider totals so Social Security ($184,500 cap), FUTA ($7,000 cap), and year-end summaries stay accurate from your first Blossom pay run.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Worker type">
                  <select
                    className={inputClass}
                    value={empWorkerType}
                    onChange={(event) => setEmpWorkerType(event.target.value === "1099" ? "1099" : "w2")}
                  >
                    <option value="w2">W-2 Employee</option>
                    <option value="1099">1099 Contractor ($0 tax withholding)</option>
                  </select>
                </Field>
                <Field label="Prior YTD tax year">
                  <input
                    className={inputClass}
                    inputMode="numeric"
                    value={priorYtdYear}
                    onChange={(event) => setPriorYtdYear(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
                    placeholder="2026"
                  />
                </Field>
                <Field label="Prior YTD gross wages ($)">
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    value={priorYtdGross}
                    onChange={(event) => setPriorYtdGross(event.target.value)}
                  />
                </Field>
                {empWorkerType === "w2" ? (
                  <>
                    <Field label="Prior YTD Social Security wages ($)">
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        value={priorYtdSsWages}
                        onChange={(event) => setPriorYtdSsWages(event.target.value)}
                      />
                    </Field>
                    <Field label="Prior YTD FUTA wages ($)">
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        value={priorYtdFutaWages}
                        onChange={(event) => setPriorYtdFutaWages(event.target.value)}
                      />
                    </Field>
                    <Field label="Prior YTD federal tax withheld ($)">
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        value={priorYtdFedWithholding}
                        onChange={(event) => setPriorYtdFedWithholding(event.target.value)}
                      />
                    </Field>
                    <Field label="Prior YTD state tax withheld ($)">
                      <input
                        className={inputClass}
                        inputMode="decimal"
                        value={priorYtdStateWithholding}
                        onChange={(event) => setPriorYtdStateWithholding(event.target.value)}
                      />
                    </Field>
                  </>
                ) : null}
              </div>
              {priorYtdNote ? <p className="text-sm text-pine">{priorYtdNote}</p> : null}
              <Button type="submit" disabled={priorYtdBusy}>
                {priorYtdBusy ? "Saving…" : "Save Prior YTD"}
              </Button>
            </form>
          ) : null}

          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Benefits</h2>
            <div className="grid gap-2">
              {data.benefits.map((benefit) => (
                <div key={benefit.benefitId} className="flex items-start justify-between gap-3 rounded-2xl bg-paper px-3 py-3">
                  <div>
                    <p className="font-medium">{benefit.name}</p>
                    <p className="text-xs text-muted">{benefit.summary}</p>
                  </div>
                  <Badge tone={benefit.status === "enrolled" ? "good" : "warn"}>{benefit.status}</Badge>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Pay stubs</h2>
            {data.stubs.length === 0 ? (
              <p className="text-sm text-muted">No payroll has been issued for this person yet.</p>
            ) : (
              <>
                <div className="mb-3 flex gap-2 overflow-x-auto">
                  {data.stubs.map((item, index) => (
                    <button
                      key={`${item.start}-${item.end}`}
                      type="button"
                      onClick={() => setStubIndex(index)}
                      className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${stubIndex === index ? "bg-pine text-white" : "border border-line"}`}
                    >
                      {formatRange(item.start, item.end)}
                    </button>
                  ))}
                </div>
                {stub ? (
                  <dl className="grid gap-2 text-sm">
                    <Row label="Status" value={stub.status} />
                    <Row label="Regular hours" value={hoursLabel(stub.regularHours)} />
                    <Row label="Overtime hours" value={hoursLabel(stub.overtimeHours)} />
                    <Row label="Tips" value={payVisible ? money(stub.tips) : "****"} />
                    <Row label="Gross pay" value={payVisible ? money(stub.grossPay) : "****"} />
                    <Row label="401(k) employee" value={payVisible ? money(stub.retirementEmployee) : "****"} />
                    <Row label="401(k) company 3%" value={payVisible ? money(stub.retirementEmployer) : "****"} />
                    <Row label="Withholding" value={payVisible ? money(stub.withholding) : "****"} />
                    <Row label="Net pay" value={payVisible ? money(stub.netPay) : "****"} />
                  </dl>
                ) : null}
              </>
            )}
          </section>

          <section className="rounded-3xl border border-line bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-medium">
                {data.employee.workerType === "1099"
                  ? `Year-end 1099-NEC contractor payment summary, ${data.w2.year}`
                  : `Year-end wage and tax summary your CPA can use for W-2s, ${data.w2.year}`}
              </h2>
              <Badge tone="pine">Year to date</Badge>
            </div>
            <p className="text-sm text-muted">
              {data.w2.employerName} · {data.w2.employerAddress}
            </p>
            <p className="mt-1 text-xs text-muted">
              Built from {data.w2.periods} processed or paid payroll {data.w2.periods === 1 ? "period" : "periods"}.
            </p>
            <dl className="mt-3 grid gap-2 text-sm">
              <Row label="Wages, tips, other compensation" value={payVisible ? money(data.w2.wages) : "****"} />
              <Row label="Income tax withheld" value={payVisible ? money(data.w2.withheld) : "****"} />
              <Row label="Social security tips" value={payVisible ? money(data.w2.tips) : "****"} />
              <Row label="401(k) deferrals" value={payVisible ? money(data.w2.deferrals) : "****"} />
              <Row label="Company 401(k) contribution" value={payVisible ? money(data.w2.employerRetirement) : "****"} />
            </dl>
          </section>

          {progress ? (
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-2 font-medium">Onboarding progress</h2>
              <p className="text-sm text-muted">
                {progress.completed} of {progress.total} steps complete
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper">
                <div className="h-full bg-pine" style={{ width: `${progress.percent}%` }} />
              </div>
            </section>
          ) : null}

          {canManageHiring(access) ? (
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-2 font-medium">Verify I-9 (Section 2)</h2>
              <p className="mb-3 text-sm text-muted">Review Section 1, record documents, and keep I-9 Verification incomplete until this step is signed.</p>
              <VerificationPanel employeeId={data.employee.id} />
            </section>
          ) : null}

          {data.onboarding.length > 0 ? (
            <section className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium">Onboarding</h2>
              <ul className="grid gap-2 text-sm">
                {data.onboarding.map((task) => (
                  <li key={task.id} className="rounded-2xl bg-paper px-3 py-2">
                    {task.done ? "Done" : "Open"} · {task.title}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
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
