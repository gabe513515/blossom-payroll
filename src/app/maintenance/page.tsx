"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatDayLabel, formatRange, formatTime, shiftPayPeriod } from "@/lib/dates";
import type { PayFrequency, TimesheetStatus } from "@/lib/types";

type Desk = {
  start: string;
  end: string;
  paySchedule: PayFrequency;
  timesheets: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    departmentName: string;
    role: string;
    workDate: string;
    clockIn: string;
    clockOut: string;
    breakMinutes: number;
    paidHours: number;
    status: TimesheetStatus;
    managerNote: string;
    missedPunch: boolean;
  }>;
  coverage: Array<{
    date: string;
    shiftCount: number;
    headcount: number;
    scheduledHours: number;
    gapCount: number;
    shifts: Array<{ id: number; employeeName: string; departmentName: string; startTime: string; endTime: string; role: string }>;
  }>;
  gaps: Array<{ date: string; department: string; startTime: string; endTime: string; scheduled: number; required: number }>;
  totals: {
    scheduledHours: number;
    shiftCount: number;
    gapCount: number;
    pendingTimesheets: number;
    coveredDays: number;
    openDays: number;
  };
};

export default function MaintenancePage() {
  const access = useAccess();
  const allowed = canManageHiring(access);
  const [data, setData] = useState<Desk | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Desk["timesheets"][number] | null>(null);
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function load(start?: string, end?: string) {
    const params = new URLSearchParams();
    if (start) params.set("start", start);
    if (end) params.set("end", end);
    const result = await api<Desk>(`/api/maintenance?${params.toString()}`);
    setData(result);
    setError("");
  }

  useEffect(() => {
    if (!allowed) return;
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the timesheet manager."));
  }, [allowed]);

  if (!allowed) {
    return (
      <div className="grid gap-5">
        <PageHeader
          eyebrow="Maintenance"
          title="Timesheet manager"
          description="Timesheet editing stays with managers, company admins, and people an admin has authorized to proxy as a manager."
        />
        <section className="rounded-3xl border border-line bg-card p-5">
          <p className="text-sm leading-6 text-muted">
            You do not currently have timesheet manager access. If a company admin granted you proxy rights, open Proxy and delegates and become that manager.
          </p>
          <Link href="/maintenance/proxy" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Open Proxy and delegates
          </Link>
        </section>
      </div>
    );
  }

  function shiftPeriod(direction: number) {
    if (!data) return;
    const next = shiftPayPeriod({ start: data.start, end: data.end }, data.paySchedule, direction);
    void load(next.start, next.end).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not switch pay periods."));
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/api/timesheets/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clockIn,
          clockOut,
          breakMinutes: Number(breakMinutes),
          managerNote: note,
          correctionReason: reason || "Timesheet manager correction",
        }),
      });
      setEditing(null);
      if (data) await load(data.start, data.end);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the timesheet.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Maintenance"
        title="Timesheet manager"
        description="Review and edit punches for the active pay period, and check scheduled coverage before payroll closes."
        actions={
          <Link href="/maintenance/proxy" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium">
            Proxy and delegates
          </Link>
        }
      />
      <ErrorBanner message={error} />

      <section className="rounded-3xl border border-line bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pay period</p>
            <p className="mt-1 font-display text-2xl text-pine-deep">{data ? formatRange(data.start, data.end) : "Loading…"}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => shiftPeriod(-1)} aria-label="Previous pay period">
              Previous
            </Button>
            <Button variant="secondary" onClick={() => shiftPeriod(1)} aria-label="Next pay period">
              Next
            </Button>
          </div>
        </div>
      </section>

      {data ? (
        <>
          <section className="rounded-3xl border border-line bg-card p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pay period coverage</p>
            <h2 className="mt-1 font-display text-2xl text-pine-deep">Scheduled coverage</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Scheduled hours" value={hoursLabel(data.totals.scheduledHours)} />
              <Stat label="Shifts" value={String(data.totals.shiftCount)} />
              <Stat label="Covered days" value={String(data.totals.coveredDays)} />
              <Stat label="Open gaps" value={String(data.totals.gapCount)} />
            </div>
            <div className="mt-4 grid gap-3">
              {data.coverage.map((day) => (
                <article key={day.date} className="rounded-2xl bg-paper p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-pine-deep">{formatDayLabel(day.date)}</p>
                    <Badge tone={day.gapCount > 0 || day.shiftCount === 0 ? "warn" : "good"}>
                      {day.shiftCount === 0 ? "No shifts" : day.gapCount > 0 ? `${day.gapCount} gaps` : "Covered"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {day.headcount} people · {hoursLabel(day.scheduledHours)} scheduled
                  </p>
                  {day.shifts.length > 0 ? (
                    <ul className="mt-2 grid gap-1 text-sm">
                      {day.shifts.map((shift) => (
                        <li key={shift.id}>
                          {shift.employeeName} · {shift.departmentName} · {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-muted">No scheduled shifts this day.</p>
                  )}
                </article>
              ))}
            </div>
            {data.gaps.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-medium text-pine-deep">Uncovered hours</p>
                <ul className="mt-2 grid gap-1 text-sm text-muted">
                  {data.gaps.map((gap) => (
                    <li key={`${gap.date}-${gap.department}-${gap.startTime}`}>
                      {formatDayLabel(gap.date)} · {gap.department} · {formatTime(gap.startTime)} – {formatTime(gap.endTime)} · {gap.scheduled}/{gap.required} scheduled
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-4 text-sm text-muted">Every department meets its minimum coverage in this pay period.</p>
            )}
          </section>

          <section className="rounded-3xl border border-line bg-card p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Timesheets</p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">Edit punches</h2>
              </div>
              <p className="text-sm text-muted">{data.totals.pendingTimesheets} pending</p>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-[720px] w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Employee</th>
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">In</th>
                    <th className="py-2 pr-3 font-medium">Out</th>
                    <th className="py-2 pr-3 font-medium">Hours</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Edit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.timesheets.map((row) => (
                    <tr key={row.id} className="border-t border-line">
                      <td className="py-3 pr-3 font-medium">{row.employeeName}</td>
                      <td className="py-3 pr-3">{formatDayLabel(row.workDate)}</td>
                      <td className="py-3 pr-3">{formatTime(row.clockIn)}</td>
                      <td className="py-3 pr-3">{row.clockOut ? formatTime(row.clockOut) : "Missing"}</td>
                      <td className="py-3 pr-3">{hoursLabel(row.paidHours)}</td>
                      <td className="py-3 pr-3">
                        <Badge tone={row.status === "approved" ? "good" : row.status === "flagged" ? "bad" : "warn"}>{row.status}</Badge>
                      </td>
                      <td className="py-3">
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setEditing(row);
                            setClockIn(row.clockIn);
                            setClockOut(row.clockOut || "17:00");
                            setBreakMinutes(String(row.breakMinutes));
                            setReason("");
                            setNote(row.managerNote);
                          }}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.timesheets.length === 0 ? <p className="mt-3 text-sm text-muted">No timesheets in this pay period.</p> : null}
            </div>
          </section>
        </>
      ) : null}

      {editing ? (
        <Modal title={`Edit ${editing.employeeName}`} onClose={() => setEditing(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Clock in">
                <input className={inputClass} type="time" value={clockIn} onChange={(event) => setClockIn(event.target.value)} />
              </Field>
              <Field label="Clock out">
                <input className={inputClass} type="time" value={clockOut} onChange={(event) => setClockOut(event.target.value)} />
              </Field>
            </div>
            <Field label="Break minutes">
              <input className={inputClass} inputMode="numeric" value={breakMinutes} onChange={(event) => setBreakMinutes(event.target.value)} />
            </Field>
            <Field label="Correction reason">
              <input className={inputClass} required value={reason} onChange={(event) => setReason(event.target.value)} />
            </Field>
            <Field label="Manager note">
              <textarea className={`${inputClass} min-h-24 py-2`} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <Button type="submit" disabled={saving}>
              Save timesheet
            </Button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-paper px-3.5 py-3">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl text-pine-deep">{value}</p>
    </div>
  );
}
