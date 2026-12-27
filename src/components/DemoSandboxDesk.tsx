"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PublicFooter } from "@/components/PublicFooter";
import {
  OFFENSE_CATALOG,
  type OffenseTier,
} from "@/lib/corrective-discipline";
import {
  applyDemoClockAction,
  calculateDemoPayroll,
  computeScheduleCoveragePercent,
  createDemoCorrectiveAction,
  createInitialDemoEmployees,
  createInitialDemoSchedule,
  DEMO_COMPANY,
  DEMO_DAYS,
  formatDemoMoney,
  previewDemoDisciplineLevel,
  toggleDemoShiftAssignment,
  type DemoCorrectiveAction,
  type DemoEmployee,
  type DemoShiftSlot,
} from "@/lib/demo-sandbox";

type TabId = "clock" | "schedule" | "actions" | "payroll";

const DEPARTMENTS: DemoEmployee["department"][] = ["Front of House", "Kitchen", "Operations"];

export function DemoSandboxDesk() {
  const [tab, setTab] = useState<TabId>("clock");
  const [employees, setEmployees] = useState<DemoEmployee[]>(() => createInitialDemoEmployees());
  const [schedule, setSchedule] = useState<DemoShiftSlot[]>(() => createInitialDemoSchedule());
  const [actions, setActions] = useState<DemoCorrectiveAction[]>([]);

  // Clock In / Out + Mandatory Timesheet Review modal
  const [selectedEmpId, setSelectedEmpId] = useState<number>(4);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewDecision, setReviewDecision] = useState<"approved" | "denied">("approved");
  const [denialReason, setDenialReason] = useState("");
  const [clockMessage, setClockMessage] = useState("");
  const [clockError, setClockError] = useState("");

  // Corrective actions state
  const [caEmpId, setCaEmpId] = useState<number>(2);
  const [caTier, setCaTier] = useState<OffenseTier>("regular");
  const tierOptions = useMemo(() => OFFENSE_CATALOG.filter((o) => o.tier === caTier), [caTier]);
  const [caOffenseCode, setCaOffenseCode] = useState<string>(OFFENSE_CATALOG[0].code);
  const [caNote, setCaNote] = useState("");
  const [caNotice, setCaNotice] = useState("");

  // Payroll state
  const [payrollRan, setPayrollRan] = useState(false);
  const [maskPay, setMaskPay] = useState(true);

  const selectedEmployee = employees.find((e) => e.id === selectedEmpId) ?? employees[0];
  const caEmployee = employees.find((e) => e.id === caEmpId) ?? employees[0];
  const coverage = useMemo(() => computeScheduleCoveragePercent(schedule), [schedule]);
  const payroll = useMemo(() => calculateDemoPayroll(employees), [employees]);

  function resetDemo() {
    setEmployees(createInitialDemoEmployees());
    setSchedule(createInitialDemoSchedule());
    setActions([]);
    setPayrollRan(false);
    setClockMessage("Sandbox reset to initial 15-person sample business.");
    setClockError("");
    setCaNotice("");
  }

  function handleClockOut() {
    setClockError("");
    const next = applyDemoClockAction(employees, selectedEmployee.id, "clock_out", undefined, "Just now");
    setEmployees(next);
    setClockMessage(`${selectedEmployee.name} clocked out cleanly.`);
  }

  function handleConfirmClockIn() {
    setClockError("");
    try {
      const next = applyDemoClockAction(
        employees,
        selectedEmployee.id,
        "clock_in",
        { decision: reviewDecision, reason: denialReason },
        "Just now",
      );
      setEmployees(next);
      setReviewOpen(false);
      setDenialReason("");
      setClockMessage(
        reviewDecision === "approved"
          ? `${selectedEmployee.name} approved their timesheet and clocked in.`
          : `${selectedEmployee.name} flagged a timesheet denial and clocked in for manager follow-up.`,
      );
    } catch (err) {
      setClockError(err instanceof Error ? err.message : "Could not complete clock-in.");
    }
  }

  function handleTierChange(nextTier: OffenseTier) {
    setCaTier(nextTier);
    const first = OFFENSE_CATALOG.find((o) => o.tier === nextTier);
    if (first) setCaOffenseCode(first.code);
  }

  function handleIssueWriteUp() {
    const record = createDemoCorrectiveAction({
      employee: caEmployee,
      tier: caTier,
      offenseCode: caOffenseCode,
      note: caNote,
    });
    setActions((prev) => [record, ...prev]);
    setEmployees((prev) =>
      prev.map((e) => (e.id === caEmployee.id ? { ...e, disciplineCount: e.disciplineCount + 1 } : e)),
    );
    setCaNote("");
    setCaNotice(`Issued ${record.resultingLevel.replace("_", " ").toUpperCase()} write-up for ${record.employeeName}.`);
  }

  const clockedInCount = employees.filter((e) => e.clockedIn).length;

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Cherry blossom tree logo for Blossom Payroll" width={52} height={52} className="h-13 w-13 rounded-2xl object-cover" priority />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav className="flex flex-wrap items-center gap-2">
          <Link href="/trust" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Trust &amp; Security
          </Link>
          <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Compare
          </Link>
          <button
            type="button"
            onClick={resetDemo}
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep hover:bg-paper"
          >
            Reset Demo
          </button>
          <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
            Start Free Month
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
        <div className="rounded-3xl border border-line bg-pine-deep p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">
                Interactive Live Sandbox · No Signup Required
              </p>
              <h1 className="mt-2 font-display text-3xl leading-tight sm:text-4xl">
                {DEMO_COMPANY.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-white/85">
                Test Blossom Payroll with 15 realistic shift-based staff in {DEMO_COMPANY.location}. All actions run locally in your browser sandbox with zero real database changes.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-white/10 px-4 py-3">
                <p className="text-xs text-white/75">Staff</p>
                <p className="text-xl font-bold">{employees.length}</p>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-3">
                <p className="text-xs text-white/75">Clocked In</p>
                <p className="text-xl font-bold text-emerald-300">{clockedInCount}</p>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-3">
                <p className="text-xs text-white/75">Coverage</p>
                <p className="text-xl font-bold">{coverage.coveragePercent}%</p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Demo workspace modules">
            {[
              { id: "clock" as const, label: "1. Clock In / Out" },
              { id: "schedule" as const, label: "2. Team Schedule & Coverage %" },
              { id: "actions" as const, label: "3. Corrective Actions" },
              { id: "payroll" as const, label: "4. Run Payroll Preview" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={
                  tab === item.id
                    ? "rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-pine-deep"
                    : "rounded-full border border-white/30 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                }
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        {tab === "clock" ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
            <div className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">Time Clock &amp; Mandatory Timesheet Review</h2>
              <p className="mt-1 text-sm text-muted">
                Choose any employee below to test bright green Clock In (with mandatory timesheet Approve/Deny) or dark red Clock Out.
              </p>

              <label className="mt-4 block text-sm font-medium text-pine-deep">
                Active Employee
                <select
                  value={selectedEmployee.id}
                  onChange={(e) => {
                    setSelectedEmpId(Number(e.target.value));
                    setClockMessage("");
                    setClockError("");
                  }}
                  className="mt-1.5 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-pine-deep"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role} · {emp.clockedIn ? "Clocked In" : "Clocked Out"})
                    </option>
                  ))}
                </select>
              </label>

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={selectedEmployee.clockedIn}
                  onClick={() => {
                    setClockError("");
                    setReviewDecision("approved");
                    setDenialReason("");
                    setReviewOpen(true);
                  }}
                  className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Clock In
                </button>
                <button
                  type="button"
                  disabled={!selectedEmployee.clockedIn}
                  onClick={handleClockOut}
                  className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-red-800 px-5 text-base font-bold text-white shadow-sm hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Clock Out
                </button>
              </div>

              {clockMessage ? (
                <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                  {clockMessage}
                </p>
              ) : null}
              {clockError ? (
                <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                  {clockError}
                </p>
              ) : null}

              {reviewOpen ? (
                <div className="mt-5 rounded-2xl border-2 border-pine bg-paper p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-copper">
                    Mandatory Clock-In Step
                  </p>
                  <h3 className="mt-1 font-display text-xl text-pine-deep">
                    Review Current Pay Period Timesheet ({selectedEmployee.name})
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Recorded hours so far: <strong>{selectedEmployee.regularHours}h regular</strong> +{" "}
                    <strong>{selectedEmployee.overtimeHours}h OT</strong>. Approve or deny before punching in.
                  </p>
                  <div className="mt-4 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setReviewDecision("approved")}
                      className={
                        reviewDecision === "approved"
                          ? "flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
                          : "flex-1 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-pine-deep"
                      }
                    >
                      Approve Timesheet
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewDecision("denied")}
                      className={
                        reviewDecision === "denied"
                          ? "flex-1 rounded-xl bg-red-800 px-4 py-2.5 text-sm font-semibold text-white"
                          : "flex-1 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-pine-deep"
                      }
                    >
                      Deny Timesheet
                    </button>
                  </div>
                  {reviewDecision === "denied" ? (
                    <label className="mt-3 block text-sm font-medium text-pine-deep">
                      Reason for Denial (required)
                      <textarea
                        value={denialReason}
                        onChange={(e) => setDenialReason(e.target.value)}
                        rows={2}
                        placeholder="Example: Missing 45 minutes from Tuesday closing shift"
                        className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-pine-deep"
                      />
                    </label>
                  ) : null}
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReviewOpen(false)}
                      className="rounded-xl border border-line bg-white px-4 py-2 text-sm text-pine-deep"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClockIn}
                      className="rounded-xl bg-pine px-4 py-2 text-sm font-semibold text-white"
                    >
                      Submit &amp; Complete Clock In
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rounded-3xl border border-line bg-white p-6">
              <h3 className="font-display text-xl text-pine-deep">Live Roster Status (15 Staff)</h3>
              <div className="mt-3 max-h-[420px] overflow-y-auto divide-y divide-line">
                {employees.map((emp) => (
                  <div key={emp.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-semibold text-pine-deep">{emp.name}</p>
                      <p className="text-xs text-muted">
                        {emp.role} · {emp.department} · Last punch: {emp.lastPunchAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          emp.timesheetReviewed === "denied"
                            ? "rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800"
                            : emp.timesheetReviewed === "approved"
                              ? "rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-pine-deep"
                              : "rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900"
                        }
                      >
                        TS: {emp.timesheetReviewed}
                      </span>
                      <span
                        className={
                          emp.clockedIn
                            ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"
                            : "rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
                        }
                      >
                        {emp.clockedIn ? "In" : "Out"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {tab === "schedule" ? (
          <div className="rounded-3xl border border-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl text-pine-deep">Team Schedule Matrix</h2>
                <p className="text-sm text-muted">
                  Click any open or filled shift cell to assign or remove staff and watch Coverage % recalculate live.
                </p>
              </div>
              <div
                data-testid="demo-coverage-badge"
                className="rounded-2xl border border-pine bg-pine-deep px-5 py-3 text-right text-white"
              >
                <p className="text-xs uppercase tracking-wider text-sky-200">Weekly Coverage</p>
                <p className="text-2xl font-bold">{coverage.coveragePercent}%</p>
                <p className="text-xs text-white/80">
                  {coverage.filledSlots}/{coverage.requiredSlots} filled · {coverage.openShifts} open
                </p>
              </div>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                    <th className="py-2 pr-3">Department</th>
                    {DEMO_DAYS.map((day) => (
                      <th key={day} className="px-2 py-2 text-center">
                        {day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {DEPARTMENTS.map((dept) => {
                    const deptStaff = employees.filter((e) => e.department === dept);
                    return (
                      <tr key={dept}>
                        <td className="py-3 pr-3 font-semibold text-pine-deep">{dept}</td>
                        {DEMO_DAYS.map((day) => {
                          const slot = schedule.find((s) => s.day === day && s.department === dept)!;
                          const full = slot.assignedEmployeeIds.length >= slot.requiredStaff;
                          const nextCandidate =
                            deptStaff.find((e) => !slot.assignedEmployeeIds.includes(e.id)) ??
                            deptStaff[0];
                          const removable = slot.assignedEmployeeIds[slot.assignedEmployeeIds.length - 1];
                          return (
                            <td key={day} className="px-1.5 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const targetId = full && removable != null ? removable : nextCandidate.id;
                                  setSchedule((prev) =>
                                    toggleDemoShiftAssignment(prev, day, dept, targetId),
                                  );
                                }}
                                className={
                                  full
                                    ? "w-full rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                                    : "w-full rounded-xl border border-amber-300 bg-amber-50 px-2 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                                }
                              >
                                {slot.assignedEmployeeIds.length}/{slot.requiredStaff}
                                <span className="block text-[10px] font-normal">
                                  {full ? "Covered" : "Click to fill"}
                                </span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === "actions" ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-line bg-white p-6">
              <h2 className="font-display text-2xl text-pine-deep">Corrective Actions Write-Up</h2>
              <p className="mt-1 text-sm text-muted">
                Progressive discipline engine: Regular starts at Level 1, Moderate jumps to Level 2+, and Serious jumps straight to Level 3.
              </p>

              <label className="mt-4 block text-sm font-medium text-pine-deep">
                Employee
                <select
                  value={caEmployee.id}
                  onChange={(e) => setCaEmpId(Number(e.target.value))}
                  className="mt-1 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-pine-deep"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.disciplineCount} prior)
                    </option>
                  ))}
                </select>
              </label>

              <div className="mt-4 flex gap-2">
                {(["regular", "moderate", "serious"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => handleTierChange(tier)}
                    className={
                      caTier === tier
                        ? "flex-1 rounded-xl bg-pine px-3 py-2 text-sm font-semibold text-white capitalize"
                        : "flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm font-medium text-pine-deep capitalize"
                    }
                  >
                    {tier}
                  </button>
                ))}
              </div>

              <label className="mt-4 block text-sm font-medium text-pine-deep">
                Offense Category ({tierOptions.length} options)
                <select
                  value={caOffenseCode}
                  onChange={(e) => setCaOffenseCode(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-pine-deep"
                >
                  {tierOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="mt-4 block text-sm font-medium text-pine-deep">
                Manager Notes
                <textarea
                  value={caNote}
                  onChange={(e) => setCaNote(e.target.value)}
                  rows={2}
                  placeholder="Document date, policy expectation, and coaching plan"
                  className="mt-1 w-full rounded-2xl border border-line bg-paper px-3.5 py-2 text-sm text-pine-deep"
                />
              </label>

              <div className="mt-4 flex items-center justify-between rounded-2xl bg-paper px-4 py-3 text-sm">
                <span className="text-muted">Resulting Discipline Level:</span>
                <span className="font-bold uppercase text-pine-deep">
                  {previewDemoDisciplineLevel(caTier, caEmployee.disciplineCount).replace("_", " ")}
                </span>
              </div>

              <button
                type="button"
                onClick={handleIssueWriteUp}
                className="mt-4 w-full rounded-2xl bg-pine px-5 py-3 text-sm font-semibold text-white hover:opacity-95"
              >
                Issue Demo Write-Up
              </button>

              {caNotice ? (
                <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
                  {caNotice}
                </p>
              ) : null}
            </div>

            <div className="rounded-3xl border border-line bg-white p-6">
              <h3 className="font-display text-xl text-pine-deep">Sandbox Write-Up Log ({actions.length})</h3>
              {actions.length === 0 ? (
                <p className="mt-3 text-sm text-muted">
                  Issue a Regular, Moderate, or Serious write-up on the left to see automatic level escalation.
                </p>
              ) : (
                <ul className="mt-4 grid gap-3">
                  {actions.map((item) => (
                    <li key={item.id} className="rounded-2xl border border-line bg-paper p-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-pine-deep">{item.employeeName}</span>
                        <span className="rounded-full bg-pine px-2.5 py-0.5 text-xs font-semibold uppercase text-white">
                          {item.resultingLevel.replace("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium uppercase text-copper">
                        {item.tier} · {item.offenseLabel}
                      </p>
                      {item.note ? <p className="mt-1 text-muted">{item.note}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {tab === "payroll" ? (
          <div className="rounded-3xl border border-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl text-pine-deep">1-Click Mock Run Payroll</h2>
                <p className="text-sm text-muted">
                  Preview biweekly gross wages, overtime (1.5x), federal/FICA taxes, net pay, and masked pay privacy.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMaskPay((m) => !m)}
                  className="rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium text-pine-deep"
                >
                  {maskPay ? "Show Pay Amounts" : "Mask Pay (****)"}
                </button>
                <button
                  type="button"
                  onClick={() => setPayrollRan(true)}
                  className="rounded-full bg-pine px-5 py-2.5 text-sm font-semibold text-white"
                >
                  {payrollRan ? "Payroll Preview Ready" : "Run Mock Payroll"}
                </button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs text-muted">Total Gross</p>
                <p className="mt-1 text-xl font-bold text-pine-deep">{formatDemoMoney(payroll.totalGross, maskPay)}</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs text-muted">Employee Taxes</p>
                <p className="mt-1 text-xl font-bold text-pine-deep">{formatDemoMoney(payroll.totalTaxes, maskPay)}</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs text-muted">Total Net Pay</p>
                <p className="mt-1 text-xl font-bold text-emerald-700">{formatDemoMoney(payroll.totalNet, maskPay)}</p>
              </div>
              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="text-xs text-muted">Cash Required (+ ER FICA)</p>
                <p className="mt-1 text-xl font-bold text-pine-deep">{formatDemoMoney(payroll.totalCashRequired, maskPay)}</p>
              </div>
            </div>

            {payrollRan ? (
              <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                Mock payroll run calculated for all {employees.length} employees. Toggle &quot;Show Pay Amounts&quot; to inspect exact line-by-line numbers, or sign up to run real payroll for your company.
              </p>
            ) : null}

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                    <th className="py-2 pr-3">Employee</th>
                    <th className="px-2 py-2">Dept</th>
                    <th className="px-2 py-2 text-right">Reg / OT</th>
                    <th className="px-2 py-2 text-right">Gross</th>
                    <th className="px-2 py-2 text-right">Fed + FICA</th>
                    <th className="px-2 py-2 text-right">Net Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {payroll.lines.map((line) => (
                    <tr key={line.employeeId}>
                      <td className="py-2.5 pr-3 font-medium text-pine-deep">{line.name}</td>
                      <td className="px-2 py-2.5 text-muted">{line.department}</td>
                      <td className="px-2 py-2.5 text-right text-muted">
                        {line.regularHours}h / {line.overtimeHours}h
                      </td>
                      <td className="px-2 py-2.5 text-right font-medium text-pine-deep">
                        {formatDemoMoney(line.grossPay, maskPay)}
                      </td>
                      <td className="px-2 py-2.5 text-right text-muted">
                        {formatDemoMoney(line.federalTax + line.ficaTax, maskPay)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-semibold text-emerald-700">
                        {formatDemoMoney(line.netPay, maskPay)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      <PublicFooter />
    </main>
  );
}
