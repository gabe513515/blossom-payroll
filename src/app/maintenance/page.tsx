"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatDayLabel, formatRange, formatTime, shiftPayPeriod } from "@/lib/dates";
import type { PayFrequency } from "@/lib/types";

type TeamRow = {
  id: number;
  name: string;
  role: string;
  departmentName: string;
  days: Array<{ date: string; hours: number }>;
  codes: { reg: number; ot: number; meal: number; pto: number };
  exceptions: string[];
  denialReason: string;
  denialAt: string;
  authorization: string;
  timesheetIds: number[];
  punches: Array<{ date: string; type: string; at: string }>;
  workDetails: Array<{
    timesheetId: number;
    date: string;
    start: string;
    end: string;
    timeCode: string;
    hourType: string;
    department: string;
    hours: number;
  }>;
  attestation: { status: string; attestedAt: string } | null;
  edits: Array<{
    id: number;
    timesheetId: number;
    actorEmail: string;
    actorName: string;
    reason: string;
    createdAt: string;
    viaProxy: boolean;
    proxyActorName: string;
    action: string;
    originalValue: string;
    newValue: string;
  }>;
  comments: Array<{ date: string; comment: string; absent: boolean }>;
};

type Desk = {
  start: string;
  end: string;
  paySchedule: PayFrequency;
  team: TeamRow[];
  timesheets: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    workDate: string;
    clockIn: string;
    clockOut: string;
    breakMinutes: number;
    managerNote: string;
  }>;
  coverage: Array<{ date: string; headcount: number; scheduledHours: number; gapCount: number }>;
  totals: { scheduledHours: number; gapCount: number; pendingTimesheets: number };
};

export default function MaintenancePage() {
  const access = useAccess();
  const allowed = canManageHiring(access);
  const [data, setData] = useState<Desk | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"summary" | "coverage">("summary");
  const [selected, setSelected] = useState<number[]>([]);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [showEdits, setShowEdits] = useState(false);
  const [editing, setEditing] = useState<Desk["timesheets"][number] | null>(null);
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [reason, setReason] = useState("");
  const [absentReason, setAbsentReason] = useState("");
  const [adding, setAdding] = useState<TeamRow | null>(null);
  const [addDate, setAddDate] = useState("");
  const [addIn, setAddIn] = useState("09:00");
  const [addOut, setAddOut] = useState("17:00");
  const [addReason, setAddReason] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [comment, setComment] = useState("");
  const [commentDate, setCommentDate] = useState("");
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

  const days = data?.team[0]?.days.map((day) => day.date) ?? [];
  const selectedTimesheetIds = useMemo(() => {
    if (!data) return [];
    return data.team.filter((row) => selected.includes(row.id)).flatMap((row) => row.timesheetIds);
  }, [data, selected]);

  if (!allowed) {
    return (
      <div className="grid gap-5">
        <PageHeader
          eyebrow="Maintenance"
          title="Timesheet manager"
          description="Timesheet editing stays with managers, company admins, and people an admin has authorized to proxy as a manager."
        />
        <section className="rounded-3xl border border-line bg-card p-5">
          <Link href="/maintenance/proxy" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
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

  async function authorize(timesheetIds: number[], action: "authorize" | "unauthorize" | "reject" | "lock") {
    if (timesheetIds.length === 0) return;
    try {
      await api("/api/maintenance/authorize", { method: "POST", body: JSON.stringify({ timesheetIds, action }) });
      if (data) await load(data.start, data.end);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update authorization.");
    }
  }

  async function savePunch() {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/api/timesheets/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clockIn,
          clockOut,
          breakMinutes: Number(breakMinutes),
          correctionReason: reason,
          editReason: reason,
        }),
      });
      setEditing(null);
      if (data) await load(data.start, data.end);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the punch.");
    } finally {
      setSaving(false);
    }
  }

  async function saveDayFlag(employeeId: number, absent: boolean) {
    if (!data) return;
    try {
      await api("/api/maintenance/day", {
        method: "POST",
        body: JSON.stringify({
          employeeId,
          workDate: commentDate || data.start,
          absent,
          comment,
          editReason: absent ? absentReason : comment,
        }),
      });
      setAbsentReason("");
      setComment("");
      await load(data.start, data.end);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the day note.");
    }
  }

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Maintenance"
        title="Timesheet manager"
        description="Review team hours, authorize timesheets, and inspect punches, work details, and edits for the pay period."
        actions={
          <Link href="/maintenance/proxy" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium">
            Proxy and delegates
          </Link>
        }
      />
      <a
        href={`/api/maintenance/audit-export${data ? `?start=${data.start}&end=${data.end}` : ""}`}
        className="inline-flex min-h-11 items-center text-sm font-medium text-pine"
      >
        Export punch edit audit
      </a>
      <ErrorBanner message={error} />

      <section className="rounded-3xl border border-line bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pay period</p>
            <p className="mt-1 font-display text-2xl text-pine-deep">{data ? formatRange(data.start, data.end) : "Loading…"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => shiftPeriod(-1)}>Previous</Button>
            <Button variant="secondary" onClick={() => shiftPeriod(1)}>Next</Button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab("summary")} className={`min-h-11 rounded-full px-4 text-sm ${tab === "summary" ? "bg-pine text-white" : "border border-line bg-white"}`}>
            My Team Summary
          </button>
          <button type="button" onClick={() => setTab("coverage")} className={`min-h-11 rounded-full px-4 text-sm ${tab === "coverage" ? "bg-pine text-white" : "border border-line bg-white"}`}>
            Pay-period coverage
          </button>
        </div>
      </section>

      {tab === "coverage" && data ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <h2 className="font-display text-2xl text-pine-deep">Pay period coverage</h2>
          <p className="mt-1 text-sm text-muted">
            {hoursLabel(data.totals.scheduledHours)} scheduled · {data.totals.gapCount} coverage gaps
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {data.coverage.map((day) => (
              <article key={day.date} className="rounded-2xl bg-paper px-3 py-3">
                <p className="font-medium text-pine-deep">{formatDayLabel(day.date)}</p>
                <p className="text-sm text-muted">{day.headcount} people · {hoursLabel(day.scheduledHours)}</p>
                <Badge tone={day.gapCount > 0 ? "warn" : "good"}>{day.gapCount > 0 ? `${day.gapCount} gaps` : "Covered"}</Badge>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "summary" && data ? (
        <section className="rounded-3xl border border-line bg-card p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            <Button onClick={() => void authorize(selectedTimesheetIds, "authorize")} disabled={selectedTimesheetIds.length === 0}>
              Authorize selected
            </Button>
            <Button variant="secondary" onClick={() => void authorize(data.team.flatMap((row) => row.timesheetIds), "authorize")}>
              Mass authorize
            </Button>
            <Button variant="secondary" onClick={() => void authorize(selectedTimesheetIds, "unauthorize")} disabled={selectedTimesheetIds.length === 0}>
              Unauthorize selected
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[1100px] w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-2 py-2"> </th>
                  <th className="px-2 py-2">Employee</th>
                  {days.map((date) => (
                    <th key={date} className="px-2 py-2">{formatDayLabel(date)}</th>
                  ))}
                  <th className="px-2 py-2">REG</th>
                  <th className="px-2 py-2">OT</th>
                  <th className="px-2 py-2">MEAL</th>
                  <th className="px-2 py-2">PTO</th>
                  <th className="px-2 py-2">Exceptions</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.team.map((row) => (
                  <Fragment key={row.id}>
                    <tr className="border-t border-line align-top">
                      <td className="px-2 py-3">
                        <input
                          type="checkbox"
                          checked={selected.includes(row.id)}
                          onChange={(event) =>
                            setSelected((current) => (event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id)))
                          }
                          aria-label={`Select ${row.name}`}
                        />
                      </td>
                      <td className="px-2 py-3">
                        <button type="button" className="text-left font-medium text-pine-deep" onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
                          {row.name}
                        </button>
                        <p className="text-xs text-muted">ID {row.id} · {row.role}</p>
                        <div className="mt-1">
                          <Badge tone={row.attestation?.status === "Attested" ? "good" : row.attestation ? "warn" : "neutral"}>
                            {row.attestation?.status ?? "Not attested"}
                          </Badge>
                        </div>
                      </td>
                      {row.days.map((day) => (
                        <td key={day.date} className="px-2 py-3">{day.hours ? hoursLabel(day.hours) : "—"}</td>
                      ))}
                      <td className="px-2 py-3">{hoursLabel(row.codes.reg)}</td>
                      <td className="px-2 py-3">{hoursLabel(row.codes.ot)}</td>
                      <td className="px-2 py-3">{hoursLabel(row.codes.meal)}</td>
                      <td className="px-2 py-3">{hoursLabel(row.codes.pto)}</td>
                      <td className="px-2 py-3">
                        <div className="flex flex-wrap gap-1">
                          {row.exceptions.length === 0 ? <span className="text-muted">None</span> : row.exceptions.map((item) => <Badge key={item} tone="warn">{item}</Badge>)}
                          {row.denialReason ? <p className="mt-1 text-xs text-alert">Denial reason: {row.denialReason}</p> : null}
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <Badge tone={row.authorization === "Authorized" ? "good" : row.authorization === "Rejected" ? "bad" : "warn"}>{row.authorization}</Badge>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Button variant="secondary" onClick={() => void authorize(row.timesheetIds, row.authorization === "Authorized" ? "unauthorize" : "authorize")}>
                            {row.authorization === "Authorized" ? "Unauthorize" : "Authorize"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {expanded === row.id ? (
                      <tr className="border-t border-line bg-paper">
                        <td colSpan={days.length + 10} className="px-3 py-4">
                          <div className="grid gap-4">
                            <div>
                              <p className="font-medium text-pine-deep">Clocks and punches</p>
                              <ul className="mt-2 grid gap-1 text-sm">
                                {row.punches.length === 0 ? <li className="text-muted">No clock punches in this period.</li> : null}
                                {row.punches.map((punch) => (
                                  <li key={`${punch.at}-${punch.type}`}>{formatDayLabel(punch.date)} · {punch.type.replaceAll("_", " ")} · {punch.at}</li>
                                ))}
                              </ul>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <Button
                                  variant="secondary"
                                  onClick={() => {
                                    setAdding(row);
                                    setAddDate(data.start);
                                    setAddReason("");
                                  }}
                                >
                                  Add punch
                                </Button>
                                {data.timesheets.filter((sheet) => sheet.employeeId === row.id).map((sheet) => (
                                  <span key={sheet.id} className="flex flex-wrap gap-2">
                                    <Button
                                      variant="secondary"
                                      onClick={() => {
                                        setEditing(sheet);
                                        setClockIn(sheet.clockIn);
                                        setClockOut(sheet.clockOut || "17:00");
                                        setBreakMinutes(String(sheet.breakMinutes));
                                        setReason("");
                                      }}
                                    >
                                      Edit punch {formatDayLabel(sheet.workDate)}
                                    </Button>
                                    <Button
                                      variant="secondary"
                                      onClick={() => {
                                        if (!deleteReason.trim()) {
                                          setError("Enter an Edit Reason before deleting a punch.");
                                          return;
                                        }
                                        void api(`/api/timesheets/${sheet.id}`, {
                                          method: "DELETE",
                                          body: JSON.stringify({ editReason: deleteReason }),
                                        })
                                          .then(() => load(data.start, data.end))
                                          .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete the punch."));
                                      }}
                                    >
                                      Delete punch {formatDayLabel(sheet.workDate)}
                                    </Button>
                                  </span>
                                ))}
                              </div>
                              <Field label="Edit Reason for delete">
                                <input className={inputClass} value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)} />
                              </Field>
                            </div>
                            <div>
                              <p className="font-medium text-pine-deep">Work details</p>
                              <table className="mt-2 w-full text-left text-sm">
                                <thead className="text-xs uppercase tracking-wide text-muted">
                                  <tr>
                                    <th className="py-1">Date</th>
                                    <th className="py-1">Start</th>
                                    <th className="py-1">End</th>
                                    <th className="py-1">Time code</th>
                                    <th className="py-1">Hour type</th>
                                    <th className="py-1">Job / department</th>
                                    <th className="py-1">Duration</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {row.workDetails.map((detail, index) => (
                                    <tr key={`${detail.timesheetId}-${detail.timeCode}-${index}`} className="border-t border-line">
                                      <td className="py-1">{formatDayLabel(detail.date)}</td>
                                      <td className="py-1">{detail.start ? formatTime(detail.start) : "—"}</td>
                                      <td className="py-1">{detail.end ? formatTime(detail.end) : "—"}</td>
                                      <td className="py-1">{detail.timeCode}</td>
                                      <td className="py-1">{detail.hourType}</td>
                                      <td className="py-1">{detail.department}</td>
                                      <td className="py-1">{hoursLabel(detail.hours)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button variant="secondary" onClick={() => setShowEdits((open) => !open)}>
                                {showEdits ? "Hide edits" : "Show edits"}
                              </Button>
                              <Button variant="secondary" onClick={() => void saveDayFlag(row.id, true)}>Mark absent</Button>
                            </div>
                            <Field label="Edit Reason for absence">
                              <input className={inputClass} value={absentReason} onChange={(event) => setAbsentReason(event.target.value)} />
                            </Field>
                            {showEdits ? (
                              <ul className="grid gap-2 text-sm">
                                {row.edits.length === 0 ? <li className="text-muted">No punch edits recorded for this period.</li> : null}
                                {row.edits.map((edit) => (
                                  <li key={`${edit.action}-${edit.id}`} className="rounded-2xl bg-paper px-3 py-2">
                                    <p className="font-medium text-pine-deep">
                                      {edit.action} · {edit.createdAt} UTC
                                    </p>
                                    <p>
                                      {edit.actorName || edit.actorEmail}
                                      {edit.viaProxy ? ` · proxy ${edit.proxyActorName || "actor"}` : ""}
                                    </p>
                                    <p>Edit Reason: {edit.reason}</p>
                                    <p className="text-xs text-muted">Original: {edit.originalValue}</p>
                                    <p className="text-xs text-muted">New: {edit.newValue}</p>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                              <input className={inputClass} type="date" value={commentDate || data.start} onChange={(event) => setCommentDate(event.target.value)} />
                              <input className={inputClass} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Manager comment" />
                              <Button variant="secondary" onClick={() => void saveDayFlag(row.id, false)}>Save comment</Button>
                            </div>
                            {row.comments.map((item) => (
                              <p key={`${item.date}-${item.comment}`} className="text-sm text-muted">
                                {formatDayLabel(item.date)} · {item.absent ? "Absent · " : ""}{item.comment}
                              </p>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {editing ? (
        <Modal title={`Edit punch · ${editing.employeeName}`} onClose={() => setEditing(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void savePunch();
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
              <input className={inputClass} value={breakMinutes} onChange={(event) => setBreakMinutes(event.target.value)} />
            </Field>
            <Field label="Edit Reason">
              <input className={inputClass} required value={reason} onChange={(event) => setReason(event.target.value)} />
            </Field>
            <Button type="submit" disabled={saving || !reason.trim()}>Save punch</Button>
          </form>
        </Modal>
      ) : null}

      {adding ? (
        <Modal title={`Add punch · ${adding.name}`} onClose={() => setAdding(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void api("/api/timesheets", {
                method: "POST",
                body: JSON.stringify({
                  employeeId: adding.id,
                  workDate: addDate,
                  clockIn: addIn,
                  clockOut: addOut,
                  breakMinutes: 0,
                  editReason: addReason,
                }),
              })
                .then(() => {
                  setAdding(null);
                  if (data) return load(data.start, data.end);
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add the punch."));
            }}
          >
            <Field label="Work date">
              <input className={inputClass} type="date" value={addDate} onChange={(event) => setAddDate(event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Clock in">
                <input className={inputClass} type="time" value={addIn} onChange={(event) => setAddIn(event.target.value)} />
              </Field>
              <Field label="Clock out">
                <input className={inputClass} type="time" value={addOut} onChange={(event) => setAddOut(event.target.value)} />
              </Field>
            </div>
            <Field label="Edit Reason">
              <input className={inputClass} required value={addReason} onChange={(event) => setAddReason(event.target.value)} />
            </Field>
            <Button type="submit" disabled={!addReason.trim()}>Save punch</Button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
