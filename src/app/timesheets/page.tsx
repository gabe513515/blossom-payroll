"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { api, hoursLabel, money } from "@/lib/api";
import { shiftPayPeriod, businessToday, formatDayLabel, formatRange, formatTime, payPeriodFor } from "@/lib/dates";
import type { Employee, PayFrequency, Timesheet, TimesheetStatus } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { ClockPanel } from "@/components/ClockPanel";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

const FILTERS: Array<"all" | TimesheetStatus> = ["all", "pending", "approved", "flagged"];

export default function TimesheetsPage() {
  const access = useAccess();
  const manager = access.role === "admin" || access.role === "specialist";
  const approver = manager || access.role === "manager";
  const [alerts, setAlerts] = useState<Array<{ id: string; title: string; detail: string }>>([]);
  const showPay = manager;
  const initial = payPeriodFor(businessToday());
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [rows, setRows] = useState<Timesheet[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Timesheet | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);

  async function openAdd() {
    try {
      const result = await api<{ employees: Employee[] }>("/api/employees");
      setEmployees(result.employees.filter((employee) => employee.status !== "inactive" && employee.status !== "terminated"));
      setAdding(true);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load employees.");
    }
  }

  async function addHours(entry: NewTimesheet) {
    setSaving(true);
    try {
      await api("/api/timesheets", { method: "POST", body: JSON.stringify(entry) });
      setAdding(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add those hours.");
    } finally {
      setSaving(false);
    }
  }

  async function load(nextStart = start, nextEnd = end) {
    try {
      const result = await api<{ timesheets: Timesheet[] }>(
        `/api/timesheets?start=${nextStart}&end=${nextEnd}`,
      );
      setRows(result.timesheets);
      const alertResult = await api<{ alerts: Array<{ id: string; title: string; detail: string }> }>("/api/alerts").catch(() => ({ alerts: [] }));
      setAlerts(alertResult.alerts);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load timesheets.");
    }
  }

  useEffect(() => {
    api<{ company: { paySchedule: PayFrequency } }>("/api/company")
      .then((result) => {
        const schedule = result.company.paySchedule;
        const period = payPeriodFor(businessToday(), schedule);
        setPaySchedule(schedule);
        setStart(period.start);
        setEnd(period.end);
      })
      .catch(() => undefined);
  }, []);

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
    const next = shiftPayPeriod({ start, end }, paySchedule, direction);
    setStart(next.start);
    setEnd(next.end);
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
          correctionReason: patch.correctionReason ?? editing.correctionReason ?? "",
          editReason: patch.correctionReason ?? editing.correctionReason ?? "",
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
            ? "Adjust punches, leave a manager note, then approve or flag the entry before payroll closes."
            : approver
              ? "Approve or flag hours. Pay amounts stay with the company admin."
              : "Your clock-in, clock-out, breaks, and tips. The admin adjusts and approves timesheets."
        }
        actions={
          approver ? (
            <>
              <Button onClick={() => void openAdd()}>
                <Plus size={16} />
                Add hours
              </Button>
              {manager ? (
                <a
                  href={`/api/timesheets/export?start=${start}&end=${end}`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium"
                >
                  <Download size={16} />
                  Export CSV
                </a>
              ) : null}
            </>
          ) : null
        }
      />
      <ErrorBanner message={error} />
      {alerts.length > 0 ? (
        <section className="mb-4 rounded-3xl border border-line bg-card p-4">
          <h2 className="mb-2 font-medium">Pre-payday alerts</h2>
          <ul className="grid gap-2 text-sm">
            {alerts.map((alert) => (
              <li key={alert.id}>
                <span className="font-medium">{alert.title}.</span> {alert.detail}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {access.employeeId ? <ClockPanel /> : null}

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
                <p className="font-medium">
                  <EmployeeNameButton employeeId={row.employeeId}>{row.employeeName}</EmployeeNameButton>
                </p>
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
            {row.missedPunch || !row.clockOut ? <p className="mt-2 text-sm text-alert">Missed clock-out</p> : null}
            {row.geofenceFlagged ? <p className="mt-1 text-sm text-alert">Geofence flag</p> : null}
            {row.managerNote ? <p className="mt-3 text-sm text-muted">{row.managerNote}</p> : null}
          </button>
        ))}
        {visible.length === 0 ? (
          <p className="rounded-3xl border border-line bg-card p-6 text-sm text-muted">
            No timesheets match this filter.
            {approver ? " Use Add hours to record time worked so it can be approved and paid." : ""}
          </p>
        ) : null}
      </div>

      {adding ? (
        <AddHoursModal
          employees={employees}
          defaultDate={start <= businessToday() && businessToday() <= end ? businessToday() : start}
          saving={saving}
          canEditPay={manager}
          onClose={() => setAdding(false)}
          onSave={addHours}
        />
      ) : null}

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
  onSave: (patch: Partial<Timesheet> & { status?: TimesheetStatus; correctionReason?: string }) => Promise<void>;
}) {
  const canFixMissed = canEditPay || Boolean(row.missedPunch) || !row.clockOut;
  const [clockIn, setClockIn] = useState(row.clockIn);
  const [clockOut, setClockOut] = useState(row.clockOut || "17:00");
  const [breakMinutes, setBreakMinutes] = useState(String(row.breakMinutes));
  const [tips, setTips] = useState(String(row.tips));
  const [managerNote, setManagerNote] = useState(row.managerNote);
  const [correctionReason, setCorrectionReason] = useState(row.correctionReason ?? "");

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
            correctionReason,
          });
        }}
      >
        {canFixMissed ? (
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
        <Field label="Edit Reason">
          <input className={inputClass} value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} />
        </Field>
        <Field label="Manager note">
          <textarea
            className={`${inputClass} min-h-24 py-2`}
            value={managerNote}
            onChange={(event) => setManagerNote(event.target.value)}
          />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          {canFixMissed ? (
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
                correctionReason,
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
                correctionReason,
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

type NewTimesheet = {
  employeeId: number;
  workDate: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: number;
  tips: number;
  status: TimesheetStatus;
  managerNote: string;
  editReason: string;
};

function AddHoursModal({
  employees,
  defaultDate,
  saving,
  canEditPay,
  onClose,
  onSave,
}: {
  employees: Employee[];
  defaultDate: string;
  saving: boolean;
  canEditPay: boolean;
  onClose: () => void;
  onSave: (entry: NewTimesheet) => Promise<void>;
}) {
  const [employeeId, setEmployeeId] = useState(employees[0] ? String(employees[0].id) : "");
  const [workDate, setWorkDate] = useState(defaultDate);
  const [clockIn, setClockIn] = useState("09:00");
  const [clockOut, setClockOut] = useState("17:00");
  const [breakMinutes, setBreakMinutes] = useState("30");
  const [tips, setTips] = useState("0");
  const [managerNote, setManagerNote] = useState("");
  const [editReason, setEditReason] = useState("");
  const [approve, setApprove] = useState(true);

  return (
    <Modal title="Add hours" onClose={onClose}>
      {employees.length === 0 ? (
        <p className="text-sm text-muted">Add an employee to the directory before recording hours.</p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave({
              employeeId: Number(employeeId),
              workDate,
              clockIn,
              clockOut,
              breakMinutes: Number(breakMinutes),
              tips: Number(tips),
              status: approve ? "approved" : "pending",
              managerNote,
              editReason,
            });
          }}
        >
          <Field label="Employee">
            <select className={inputClass} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.firstName} {employee.lastName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Work date">
            <input className={inputClass} type="date" value={workDate} onChange={(event) => setWorkDate(event.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Clock in">
              <input className={inputClass} type="time" value={clockIn} onChange={(event) => setClockIn(event.target.value)} required />
            </Field>
            <Field label="Clock out">
              <input className={inputClass} type="time" value={clockOut} onChange={(event) => setClockOut(event.target.value)} required />
            </Field>
          </div>
          <Field label="Break minutes">
            <input className={inputClass} inputMode="numeric" value={breakMinutes} onChange={(event) => setBreakMinutes(event.target.value)} />
          </Field>
          {canEditPay ? (
            <Field label="Tips">
              <input className={inputClass} inputMode="decimal" value={tips} onChange={(event) => setTips(event.target.value)} />
            </Field>
          ) : null}
          <Field label="Manager note">
            <textarea
              className={`${inputClass} min-h-20 py-2`}
              value={managerNote}
              onChange={(event) => setManagerNote(event.target.value)}
            />
          </Field>
          <Field label="Edit Reason">
            <input className={inputClass} required value={editReason} onChange={(event) => setEditReason(event.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={approve} onChange={(event) => setApprove(event.target.checked)} />
            Approve these hours now
          </label>
          <div className="mt-2">
            <Button type="submit" disabled={saving || !employeeId}>
              Save hours
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
