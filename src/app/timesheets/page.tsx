"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { api, hoursLabel, money } from "@/lib/api";
import { addDays, DEMO_TODAY, formatDayLabel, formatRange, formatTime, payPeriodFor } from "@/lib/dates";
import type { Timesheet, TimesheetStatus } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

const FILTERS: Array<"all" | TimesheetStatus> = ["all", "pending", "approved", "flagged"];

export default function TimesheetsPage() {
  const access = useAccess();
  const manager = access.level === "manager";
  const approver = manager || access.role === "manager";
  const showPay = manager;
  const initial = payPeriodFor(DEMO_TODAY);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [rows, setRows] = useState<Timesheet[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Timesheet | null>(null);
  const [saving, setSaving] = useState(false);

  async function load(nextStart = start, nextEnd = end) {
    try {
      const result = await api<{ timesheets: Timesheet[] }>(
        `/api/timesheets?start=${nextStart}&end=${nextEnd}`,
      );
      setRows(result.timesheets);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load timesheets.");
    }
  }

  useEffect(() => {
    void load(start, end);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end]);

  const visible = useMemo(
    () => (filter === "all" ? rows : rows.filter((row) => row.status === filter)),
    [rows, filter],
  );

  const pending = rows.filter((row) => row.status === "pending").length;
  const flagged = rows.filter((row) => row.status === "flagged").length;

  function shiftPeriod(direction: number) {
    const nextStart = addDays(start, direction * 14);
    setStart(nextStart);
    setEnd(addDays(nextStart, 13));
  }

  async function save(patch: Partial<Timesheet> & { status?: TimesheetStatus }) {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/api/timesheets/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clockIn: patch.clockIn ?? editing.clockIn,
          clockOut: patch.clockOut ?? editing.clockOut,
          breakMinutes: patch.breakMinutes ?? editing.breakMinutes,
          managerNote: patch.managerNote ?? editing.managerNote,
          tips: patch.tips ?? editing.tips,
          status: patch.status ?? editing.status,
        }),
      });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the timesheet.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Timesheets"
        title={approver ? "Pay period review" : "My hours"}
        description={
          manager
            ? "Adjust punches, leave a manager note, then approve or flag the entry before biweekly payroll closes or daily pay is run."
            : approver
              ? "Approve or flag hours. Pay amounts stay with the company admin."
              : "Your clock-in, clock-out, breaks, and tips. The admin adjusts and approves timesheets."
        }
        actions={
          manager ? (
            <a href={`/api/timesheets/export?start=${start}&end=${end}`}>
              <Button variant="secondary">
                <Download size={16} />
                Export CSV
              </Button>
            </a>
          ) : null
        }
      />
      <ErrorBanner message={error} />

      <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-line bg-card px-3 py-3">
        <Button variant="secondary" onClick={() => shiftPeriod(-1)} aria-label="Previous pay period">
          <ChevronLeft size={16} />
        </Button>
        <div className="text-center">
          <p className="font-medium">{formatRange(start, end)}</p>
          <p className="text-xs text-muted">
            {pending} pending · {flagged} flagged
          </p>
        </div>
        <Button variant="secondary" onClick={() => shiftPeriod(1)} aria-label="Next pay period">
          <ChevronRight size={16} />
        </Button>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm capitalize ${
              filter === item ? "bg-pine text-white" : "border border-line bg-card"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="grid gap-3">
        {visible.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => {
              if (approver) setEditing(row);
            }}
            className="rounded-3xl border border-line bg-card p-4 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{row.employeeName}</p>
                <p className="text-xs text-muted">
                  {row.departmentName} · {row.role} · {formatDayLabel(row.workDate)}
                </p>
              </div>
              <StatusBadge status={row.status} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <p>
                <span className="block text-xs text-muted">In</span>
                {formatTime(row.clockIn)}
              </p>
              <p>
                <span className="block text-xs text-muted">Out</span>
                {formatTime(row.clockOut)}
              </p>
              <p>
                <span className="block text-xs text-muted">Break</span>
                {row.breakMinutes} min
              </p>
              <p>
                <span className="block text-xs text-muted">Paid</span>
                {hoursLabel(row.paidHours)}
                {showPay ? ` · ${money(row.laborCost)}` : ""}
              </p>
              {showPay || !approver ? (
                <p>
                  <span className="block text-xs text-muted">Tips</span>
                  {money(row.tips)}
                </p>
              ) : null}
            </div>
            {row.managerNote ? <p className="mt-3 text-sm text-muted">{row.managerNote}</p> : null}
          </button>
        ))}
        {visible.length === 0 ? (
          <p className="rounded-3xl border border-line bg-card p-6 text-sm text-muted">
            No timesheets match this filter.
          </p>
        ) : null}
      </div>

      {editing ? (
        <TimesheetEditor
          row={editing}
          saving={saving}
          canEditPay={manager}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      ) : null}
    </div>
  );
}

function StatusBadge({ status }: { status: TimesheetStatus }) {
  if (status === "approved") return <Badge tone="good">Approved</Badge>;
  if (status === "flagged") return <Badge tone="bad">Flagged</Badge>;
  return <Badge tone="warn">Pending</Badge>;
}

function TimesheetEditor({
  row,
  saving,
  canEditPay,
  onClose,
  onSave,
}: {
  row: Timesheet;
  saving: boolean;
  canEditPay: boolean;
  onClose: () => void;
  onSave: (patch: Partial<Timesheet> & { status?: TimesheetStatus }) => Promise<void>;
}) {
  const [clockIn, setClockIn] = useState(row.clockIn);
  const [clockOut, setClockOut] = useState(row.clockOut);
  const [breakMinutes, setBreakMinutes] = useState(String(row.breakMinutes));
  const [tips, setTips] = useState(String(row.tips));
  const [managerNote, setManagerNote] = useState(row.managerNote);

  return (
    <Modal title={row.employeeName} onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        {formatDayLabel(row.workDate)} · {row.role}
      </p>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({
            clockIn,
            clockOut,
            breakMinutes: Number(breakMinutes),
            tips: Number(tips),
            managerNote,
          });
        }}
      >
        {canEditPay ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Clock in">
                <input className={inputClass} type="time" value={clockIn} onChange={(event) => setClockIn(event.target.value)} />
              </Field>
              <Field label="Clock out">
                <input className={inputClass} type="time" value={clockOut} onChange={(event) => setClockOut(event.target.value)} />
              </Field>
            </div>
            <Field label="Break minutes">
              <input
                className={inputClass}
                inputMode="numeric"
                value={breakMinutes}
                onChange={(event) => setBreakMinutes(event.target.value)}
              />
            </Field>
            <Field label="Tips">
              <input className={inputClass} inputMode="decimal" value={tips} onChange={(event) => setTips(event.target.value)} />
            </Field>
          </>
        ) : (
          <p className="text-sm text-muted">
            {row.clockIn}–{row.clockOut} · {row.breakMinutes} min break. Pay stays with the company admin.
          </p>
        )}
        <Field label="Manager note">
          <textarea
            className={`${inputClass} min-h-24 py-2`}
            value={managerNote}
            onChange={(event) => setManagerNote(event.target.value)}
          />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          {canEditPay ? (
            <Button type="submit" disabled={saving}>
              Save changes
            </Button>
          ) : null}
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() =>
              void onSave({
                clockIn,
                clockOut,
                breakMinutes: Number(breakMinutes),
                tips: Number(tips),
                managerNote,
                status: "approved",
              })
            }
          >
            Approve
          </Button>
          <Button
            variant="danger"
            disabled={saving}
            onClick={() =>
              void onSave({
                clockIn,
                clockOut,
                breakMinutes: Number(breakMinutes),
                tips: Number(tips),
                managerNote,
                status: "flagged",
              })
            }
          >
            Flag
          </Button>
        </div>
      </form>
    </Modal>
  );
}
