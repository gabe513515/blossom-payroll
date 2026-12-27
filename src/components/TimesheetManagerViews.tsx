"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Field, inputClass } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatDayLabel, formatTime } from "@/lib/dates";

export type TimesheetManagerDesk = {
  weekStart: string;
  days: string[];
  departments: Array<{ id: number; name: string }>;
  employees: Array<{ id: number; name: string; role: string; departmentId: number; departmentName: string }>;
  staffing: Array<{
    departmentId: number;
    departmentName: string;
    requiredHeadcount: number;
    requiredHours: number;
    scheduledHours: number;
    underDays: number;
    overDays: number;
    status: string;
    days: Array<{ date: string; scheduledHeadcount: number; scheduledHours: number; requiredHeadcount: number; status: string }>;
  }>;
  forecast: {
    rows: Array<{
      date: string;
      department: string;
      dayPart: string;
      requiredHeadcount: number;
      requiredHours: number;
      scheduledHeadcount: number;
      scheduledHours: number;
      gapHours: number;
      status: string;
    }>;
    warnings: Array<{ employeeName: string; kind: string; message: string }>;
    overtimeRiskCount: number;
    coverageGapHours: number;
  };
  audit: Array<{
    id: number;
    actorName: string;
    viaProxy: boolean;
    action: string;
    reason: string;
    createdAt: string;
    beforeValues: string;
    afterValues: string;
  }>;
  incidents: Array<{
    id: number;
    employeeName: string;
    changeType: string;
    reason: string;
    notifiedAt: string;
    premiumOwed: boolean;
    premiumHours: number;
    noticeHours: number;
  }>;
  settings: { noticeHours: number; premiumHours: number; maxWeeklyHours: number; minRestHours: number };
  openShifts: Array<{
    id: number;
    departmentName: string;
    date: string;
    startTime: string;
    endTime: string;
    shiftType: string;
    status: string;
    notes: string;
  }>;
  reviews: Array<{ id: number; employeeName: string; kind: string; status: string; violations: string[] }>;
  templates: Array<{ id: number; name: string }>;
};

type View = "matrix" | "staffing" | "billboard" | "forecast" | "audit";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "matrix", label: "Matrix View" },
  { id: "staffing", label: "Central Staffing" },
  { id: "billboard", label: "Shift Billboard" },
  { id: "forecast", label: "Labor Forecast" },
  { id: "audit", label: "Audit History" },
];

export function TimesheetManagerViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div className="mb-3 -mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:mb-4 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
      {VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={`min-h-10 shrink-0 whitespace-nowrap rounded-full px-3 text-sm md:min-h-11 md:px-4 ${view === item.id ? "bg-pine text-white" : "border border-line bg-card text-ink"}`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function TimesheetManagerViews({
  view,
  desk,
  week,
  onReload,
  onError,
}: {
  view: Exclude<View, "matrix">;
  desk: TimesheetManagerDesk;
  week: string;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  if (view === "staffing") return <CentralStaffing desk={desk} onReload={onReload} onError={onError} />;
  if (view === "billboard") return <ManagerBillboard desk={desk} onReload={onReload} onError={onError} />;
  if (view === "forecast") return <LaborForecast desk={desk} week={week} onReload={onReload} onError={onError} />;
  return <AuditHistory desk={desk} />;
}

function CentralStaffing({
  desk,
  onReload,
  onError,
}: {
  desk: TimesheetManagerDesk;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [employeeId, setEmployeeId] = useState(desk.employees[0]?.id ?? 0);
  const [targetDepartmentId, setTargetDepartmentId] = useState(desk.departments[0]?.id ?? 0);
  const [date, setDate] = useState(desk.days[0] ?? desk.weekStart);
  const [startTime, setStartTime] = useState("11:00");
  const [endTime, setEndTime] = useState("19:00");
  const [reason, setReason] = useState("Operational Need");
  const [busy, setBusy] = useState(false);

  return (
    <div className="grid gap-4">
      <section className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="min-w-[880px] w-full text-left text-sm">
          <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-3">Team</th>
              {desk.days.map((day) => (
                <th key={day} className="px-2 py-3 text-center">
                  {formatDayLabel(day)}
                </th>
              ))}
              <th className="px-3 py-3">Week</th>
            </tr>
          </thead>
          <tbody>
            {desk.staffing.map((team) => (
              <tr key={team.departmentId} className="border-t border-line">
                <th className="px-3 py-3 font-medium text-pine-deep">
                  {team.departmentName}
                  <p className="text-xs font-normal text-muted">
                    Need {team.requiredHeadcount} · {hoursLabel(team.scheduledHours)} / {hoursLabel(team.requiredHours)}
                  </p>
                </th>
                {team.days.map((day) => (
                  <td key={day.date} className="px-2 py-3 text-center">
                    <p className="font-medium">
                      {day.scheduledHeadcount}/{day.requiredHeadcount}
                    </p>
                    <p className="text-xs text-muted">{hoursLabel(day.scheduledHours)}</p>
                    <div className="mt-1 flex justify-center">
                      <Badge tone={day.status === "Under" ? "bad" : day.status === "Over" ? "warn" : "good"}>{day.status}</Badge>
                    </div>
                  </td>
                ))}
                <td className="px-3 py-3">
                  <Badge tone={team.status === "Under" ? "bad" : team.status === "Over" ? "warn" : "good"}>{team.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Float / reallocate staff</h2>
        <p className="mt-1 text-sm text-muted">Move an available teammate onto another team to cover a gap. The employee is notified and the float is written to audit history.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Field label="Employee">
            <select className={inputClass} value={employeeId} onChange={(event) => setEmployeeId(Number(event.target.value))}>
              {desk.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name} · {employee.departmentName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cover team">
            <select className={inputClass} value={targetDepartmentId} onChange={(event) => setTargetDepartmentId(Number(event.target.value))}>
              {desk.departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Start">
            <input className={inputClass} type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
          </Field>
          <Field label="End">
            <input className={inputClass} type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
          </Field>
          <Field label="Change reason">
            <select className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)}>
              <option>Operational Need</option>
              <option>Demand Spike</option>
              <option>Unplanned Absence</option>
              <option>Employee Requested</option>
            </select>
          </Field>
        </div>
        <div className="mt-3">
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void api("/api/schedule/workforce", {
                method: "POST",
                body: JSON.stringify({
                  action: "float",
                  employeeId,
                  targetDepartmentId,
                  date,
                  startTime,
                  endTime,
                  reason,
                }),
              })
                .then(() => onReload())
                .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not float that teammate."))
                .finally(() => setBusy(false));
            }}
          >
            Float staff
          </Button>
        </div>
      </section>
    </div>
  );
}

function ManagerBillboard({
  desk,
  onReload,
  onError,
}: {
  desk: TimesheetManagerDesk;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [departmentId, setDepartmentId] = useState(desk.departments[0]?.id ?? 0);
  const [date, setDate] = useState(desk.days[0] ?? desk.weekStart);
  const [startTime, setStartTime] = useState("16:00");
  const [endTime, setEndTime] = useState("22:00");
  const open = desk.openShifts.filter((row) => row.status === "open" || row.status === "pending_review");

  return (
    <div className="grid gap-4">
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Post an open shift</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <Field label="Team">
            <select className={inputClass} value={departmentId} onChange={(event) => setDepartmentId(Number(event.target.value))}>
              {desk.departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input className={inputClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Start">
            <input className={inputClass} type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
          </Field>
          <Field label="End">
            <input className={inputClass} type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
          </Field>
        </div>
        <div className="mt-3">
          <Button
            onClick={() =>
              void api("/api/schedule/workforce", {
                method: "POST",
                body: JSON.stringify({ action: "post", departmentId, date, startTime, endTime }),
              })
                .then(() => onReload())
                .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not post the open shift."))
            }
          >
            Post open shift
          </Button>
        </div>
      </section>
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Open shifts</h2>
        {open.length === 0 ? <p className="mt-2 text-sm text-muted">No open shifts this week.</p> : null}
        {open.map((shift) => (
          <div key={shift.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
            <span>
              {shift.departmentName} · {formatDayLabel(shift.date)} {formatTime(shift.startTime)}–{formatTime(shift.endTime)}
              {shift.shiftType === "on_call" ? " · On-Call" : ""}
            </span>
            <Badge tone={shift.status === "pending_review" ? "warn" : "pine"}>{shift.status === "pending_review" ? "Needs approval" : "Open"}</Badge>
          </div>
        ))}
      </section>
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Compliance approvals</h2>
        {desk.reviews.filter((row) => row.status === "pending").length === 0 ? (
          <p className="mt-2 text-sm text-muted">No flagged claims waiting for approval.</p>
        ) : null}
        {desk.reviews
          .filter((row) => row.status === "pending")
          .map((review) => (
            <div key={review.id} className="mt-3 rounded-2xl bg-paper px-3 py-3 text-sm">
              <p className="font-medium">
                {review.employeeName} · {review.kind}
              </p>
              <ul className="mt-1 list-disc pl-5 text-alert">
                {review.violations.map((violation) => (
                  <li key={violation}>{violation}</li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <Button
                  onClick={() =>
                    void api("/api/schedule/workforce", {
                      method: "POST",
                      body: JSON.stringify({ action: "decide-claim", reviewId: review.id, approve: true }),
                    })
                      .then(() => onReload())
                      .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not approve the claim."))
                  }
                >
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    void api("/api/schedule/workforce", {
                      method: "POST",
                      body: JSON.stringify({ action: "decide-claim", reviewId: review.id, approve: false }),
                    })
                      .then(() => onReload())
                      .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not decline the claim."))
                  }
                >
                  Decline
                </Button>
              </div>
            </div>
          ))}
      </section>
    </div>
  );
}

function LaborForecast({
  desk,
  week,
  onReload,
  onError,
}: {
  desk: TimesheetManagerDesk;
  week: string;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [preview, setPreview] = useState<{
    assignments: Array<{ employeeName: string; departmentName: string; date: string; startTime: string; endTime: string; hours: number; notes: string[] }>;
    coverageImprovement: number;
    hoursAdded: number;
    flagged: number;
    coverageBefore: number;
    coverageAfter: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const under = useMemo(() => desk.forecast.rows.filter((row) => row.status === "Under").length, [desk.forecast.rows]);

  return (
    <div className="grid gap-4">
      <section className="grid gap-3 md:grid-cols-3">
        <article className="rounded-3xl border border-line bg-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Coverage gap hours</p>
          <p className="mt-1 font-display text-3xl text-pine-deep">{hoursLabel(desk.forecast.coverageGapHours)}</p>
        </article>
        <article className="rounded-3xl border border-line bg-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Understaffed day-parts</p>
          <p className="mt-1 font-display text-3xl text-pine-deep">{under}</p>
        </article>
        <article className="rounded-3xl border border-line bg-card p-4">
          <p className="text-xs uppercase tracking-wide text-muted">Overtime risk</p>
          <p className="mt-1 font-display text-3xl text-pine-deep">{desk.forecast.overtimeRiskCount}</p>
        </article>
      </section>
      <section className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="min-w-[820px] w-full text-left text-sm">
          <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-3">Day</th>
              <th className="px-3 py-3">Team</th>
              <th className="px-3 py-3">Day-part</th>
              <th className="px-3 py-3">Demand</th>
              <th className="px-3 py-3">Scheduled</th>
              <th className="px-3 py-3">Gap</th>
              <th className="px-3 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {desk.forecast.rows.map((row) => (
              <tr key={`${row.date}-${row.department}`} className="border-t border-line">
                <td className="px-3 py-2">{formatDayLabel(row.date)}</td>
                <td className="px-3 py-2">{row.department}</td>
                <td className="px-3 py-2">{row.dayPart}</td>
                <td className="px-3 py-2">
                  {row.requiredHeadcount} · {hoursLabel(row.requiredHours)}
                </td>
                <td className="px-3 py-2">
                  {row.scheduledHeadcount} · {hoursLabel(row.scheduledHours)}
                </td>
                <td className="px-3 py-2">{hoursLabel(row.gapHours)}</td>
                <td className="px-3 py-2">
                  <Badge tone={row.status === "Under" ? "bad" : row.status === "Over" ? "warn" : "good"}>{row.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Availability, rest, and policy warnings</h2>
        {desk.forecast.warnings.length === 0 ? <p className="mt-2 text-sm text-muted">No compliance warnings this week.</p> : null}
        {desk.forecast.warnings.map((warning) => (
          <p key={`${warning.employeeName}-${warning.message}`} className="mt-2 text-sm">
            <span className="font-medium">{warning.employeeName}</span> · {warning.message}
          </p>
        ))}
      </section>
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Schedule auto-assign</h2>
        <p className="mt-1 text-sm text-muted">Preview a constraint-based fill for coverage gaps, then apply the assignments.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void api<NonNullable<typeof preview>>("/api/schedule/workforce", {
                method: "POST",
                body: JSON.stringify({ action: "auto-preview", weekStart: week, allowCrossTeam: true }),
              })
                .then(setPreview)
                .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not preview auto-assign."))
                .finally(() => setBusy(false));
            }}
          >
            Preview assignments
          </Button>
          <Button
            disabled={busy || !preview}
            onClick={() => {
              setBusy(true);
              void api("/api/schedule/workforce", {
                method: "POST",
                body: JSON.stringify({ action: "auto-apply", weekStart: week, allowCrossTeam: true, reason: "Operational Need" }),
              })
                .then(() => onReload())
                .catch((err: unknown) => onError(err instanceof Error ? err.message : "Could not apply auto-assign."))
                .finally(() => setBusy(false));
            }}
          >
            Apply assignments
          </Button>
        </div>
        {preview ? (
          <div className="mt-4">
            <p className="text-sm">
              Coverage {preview.coverageBefore}% → {preview.coverageAfter}% ({preview.coverageImprovement}% improvement) · {hoursLabel(preview.hoursAdded)} added · {preview.flagged} flagged
            </p>
            {preview.assignments.length === 0 ? <p className="mt-2 text-sm text-muted">No compliant assignments were available.</p> : null}
            {preview.assignments.map((row) => (
              <p key={`${row.employeeName}-${row.date}-${row.startTime}`} className="mt-2 text-sm">
                {row.employeeName} · {row.departmentName} · {formatDayLabel(row.date)} {formatTime(row.startTime)}–{formatTime(row.endTime)}
                {row.notes.length ? ` · ${row.notes.join(", ")}` : " · Compliant"}
              </p>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function AuditHistory({ desk }: { desk: TimesheetManagerDesk }) {
  return (
    <div className="grid gap-4">
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Fair scheduling incidents</h2>
        <p className="mt-1 text-sm text-muted">
          Notice threshold {desk.settings.noticeHours} hours · predictability premium {desk.settings.premiumHours} hour
          {desk.settings.premiumHours === 1 ? "" : "s"}
        </p>
        {desk.incidents.length === 0 ? <p className="mt-2 text-sm text-muted">No last-minute schedule changes this period.</p> : null}
        {desk.incidents.map((incident) => (
          <article key={incident.id} className="mt-3 rounded-2xl bg-paper px-3 py-3 text-sm">
            <p className="font-medium">
              {incident.employeeName} · {incident.changeType} · {incident.reason}
            </p>
            <p className="mt-1 text-muted">Employee notified {incident.notifiedAt}</p>
            <p className="mt-1">
              {incident.premiumOwed
                ? `Predictability premium owed: ${incident.premiumHours} hour${incident.premiumHours === 1 ? "" : "s"}`
                : "No predictability premium · employee-initiated or exempt"}
            </p>
          </article>
        ))}
      </section>
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="font-medium text-pine-deep">Schedule audit history</h2>
        {desk.audit.length === 0 ? <p className="mt-2 text-sm text-muted">No schedule changes recorded yet.</p> : null}
        {desk.audit.map((event) => (
          <article key={event.id} className="mt-3 border-t border-line pt-3 text-sm">
            <p className="font-medium">
              {event.action} · {event.actorName}
              {event.viaProxy ? " · via proxy" : ""}
            </p>
            <p className="text-muted">
              {event.createdAt}
              {event.reason ? ` · ${event.reason}` : ""}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
