"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api, hoursLabel } from "@/lib/api";
import { addDays, businessToday, formatDayLabel, formatRange, formatTime, startOfWeek } from "@/lib/dates";
import type { CoverageGap, Department, Employee, OvertimeRisk, Shift } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

type StaffRow = Employee & { scheduledHours: number; shifts: Shift[] };

type ScheduleResponse = {
  weekStart: string;
  weekEnd: string;
  days: string[];
  departments: Department[];
  employees: StaffRow[];
  shifts: Shift[];
  gaps: CoverageGap[];
  overtimeRisks: OvertimeRisk[];
};

type Draft = {
  id?: number;
  employeeId: number;
  date: string;
  startTime: string;
  endTime: string;
  notes: string;
};

const emptyDraft = (employeeId: number, date: string): Draft => ({
  employeeId,
  date,
  startTime: "09:00",
  endTime: "17:00",
  notes: "",
});

export default function SchedulePage() {
  const access = useAccess();
  const manager = access.level === "manager";
  const teamView = manager || access.role === "manager";
  const [week, setWeek] = useState(startOfWeek(businessToday()));
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [day, setDay] = useState(businessToday());
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [board, setBoard] = useState<{
    settings: { enabled: boolean };
    openDrops: Array<{ id: number; shiftId: number; fromEmployeeName: string; shiftDate: string; startTime: string; endTime: string; fromEmployeeId: number }>;
    pendingSwaps: Array<{ id: number; fromEmployeeName: string; toEmployeeName: string; status: string; toEmployeeId: number | null }>;
    responsibilityNotice: string;
  } | null>(null);
  const [dropShiftId, setDropShiftId] = useState<number | null>(null);

  async function load(nextWeek = week) {
    try {
      const result = await api<ScheduleResponse>(`/api/schedule?week=${nextWeek}`);
      setData(result);
      const shiftBoard = await api<NonNullable<typeof board>>("/api/shift-board").catch(() => null);
      setBoard(shiftBoard);
      setError("");
      if (!result.days.includes(day)) setDay(result.days.includes(businessToday()) ? businessToday() : result.days[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the schedule.");
    }
  }

  useEffect(() => {
    void load(week);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week]);

  const activeEmployees = useMemo(
    () => data?.employees.filter((employee) => employee.status === "active") ?? [],
    [data],
  );

  async function saveDraft() {
    if (!draft) return;
    setSaving(true);
    try {
      if (draft.id) {
        await api(`/api/shifts/${draft.id}`, { method: "PATCH", body: JSON.stringify(draft) });
      } else {
        await api("/api/shifts", { method: "POST", body: JSON.stringify(draft) });
      }
      setDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the shift.");
    } finally {
      setSaving(false);
    }
  }

  async function removeShift() {
    if (!draft?.id) return;
    setSaving(true);
    try {
      await api(`/api/shifts/${draft.id}`, { method: "DELETE" });
      setDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the shift.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Scheduling"
        title={teamView ? "Weekly floor" : "My schedule"}
        description={
          manager
            ? "Shifts are grouped by department. Overnight shifts that end after midnight are allowed. Meal rules come from company timekeeping settings."
            : teamView
              ? "See the team schedule. Pay rates stay with the company admin."
              : "Your shifts for the week. The admin adds, moves, and removes shifts."
        }
        actions={
          manager ? (
            <Button onClick={() => setDraft(emptyDraft(activeEmployees[0]?.id ?? 1, day))}>
              <Plus size={16} />
              Add shift
            </Button>
          ) : null
        }
      />
      <ErrorBanner message={error} />
      {board?.settings.enabled ? (
        <section className="mb-4 rounded-3xl border border-line bg-card p-4">
          <h2 className="font-medium">Shift swap and open shifts</h2>
          <p className="mt-2 text-sm text-muted">{board.responsibilityNotice}</p>
          {access.employeeId
            ? data?.shifts
                .filter((shift) => shift.employeeId === access.employeeId)
                .map((shift) => (
                  <div key={shift.id} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span>
                      {formatDayLabel(shift.date)} {formatTime(shift.startTime)}–{formatTime(shift.endTime)}
                    </span>
                    <Button variant="secondary" onClick={() => setDropShiftId(shift.id)}>
                      Drop shift
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        const teammate = data.employees.find((employee) => employee.id !== access.employeeId);
                        if (!teammate) return;
                        void api("/api/shift-board", {
                          method: "POST",
                          body: JSON.stringify({ action: "swap", shiftId: shift.id, toEmployeeId: teammate.id }),
                        })
                          .then(() => load())
                          .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not request the swap."));
                      }}
                    >
                      Request swap
                    </Button>
                    {board.openDrops.some((drop) => drop.shiftId === shift.id) ? (
                      <p className="w-full text-sm text-alert">{board.responsibilityNotice}</p>
                    ) : null}
                  </div>
                ))
            : null}
          <h3 className="mt-4 font-medium">Open-shift board</h3>
          {board.openDrops.length === 0 ? <p className="text-sm text-muted">No open shifts.</p> : null}
          {board.openDrops.map((drop) => (
            <div key={drop.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
              <span>
                {drop.fromEmployeeName} · {formatDayLabel(drop.shiftDate)} {formatTime(drop.startTime)}–{formatTime(drop.endTime)}
              </span>
              {access.employeeId && drop.fromEmployeeId !== access.employeeId ? (
                <Button
                  onClick={() =>
                    void api("/api/shift-board", { method: "POST", body: JSON.stringify({ action: "pickup", requestId: drop.id }) })
                      .then(() => load())
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not pick up the shift."))
                  }
                >
                  Pick up
                </Button>
              ) : null}
            </div>
          ))}
          {board.pendingSwaps.map((swap) => (
            <div key={swap.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                Swap: {swap.fromEmployeeName} → {swap.toEmployeeName} ({swap.status})
              </span>
              {swap.status === "pending" && swap.toEmployeeId === access.employeeId ? (
                <span className="flex gap-2">
                  <Button onClick={() => void api("/api/shift-board", { method: "POST", body: JSON.stringify({ action: "respond", requestId: swap.id, accept: true }) }).then(() => load())}>
                    Accept
                  </Button>
                  <Button variant="secondary" onClick={() => void api("/api/shift-board", { method: "POST", body: JSON.stringify({ action: "respond", requestId: swap.id, accept: false }) }).then(() => load())}>
                    Decline
                  </Button>
                </span>
              ) : null}
              {teamView && (swap.status === "pending" || swap.status === "accepted") ? (
                <Button onClick={() => void api("/api/shift-board", { method: "POST", body: JSON.stringify({ action: "decide", requestId: swap.id, approve: true }) }).then(() => load())}>
                  Approve swap
                </Button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
      {dropShiftId ? (
        <Modal title="Drop this shift?" onClose={() => setDropShiftId(null)}>
          <p className="text-sm font-medium text-alert">You are still held responsible to work this shift unless another team member picks it up.</p>
          <div className="mt-4 flex gap-2">
            <Button
              onClick={() =>
                void api("/api/shift-board", { method: "POST", body: JSON.stringify({ action: "drop", shiftId: dropShiftId }) })
                  .then(() => {
                    setDropShiftId(null);
                    return load();
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not drop the shift."))
              }
            >
              Drop shift
            </Button>
            <Button variant="secondary" onClick={() => setDropShiftId(null)}>
              Keep shift
            </Button>
          </div>
        </Modal>
      ) : null}

      <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-line bg-card px-3 py-3">
        <Button variant="secondary" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">
          <ChevronLeft size={16} />
        </Button>
        <div className="text-center">
          <p className="font-medium">{data ? formatRange(data.weekStart, data.weekEnd) : "Loading week"}</p>
          <p className="text-xs text-muted">Monday through Sunday</p>
        </div>
        <Button variant="secondary" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week">
          <ChevronRight size={16} />
        </Button>
      </div>

      {data && teamView ? (
        <div className="mb-4 grid gap-3 md:grid-cols-2">
          <AlertCard
            title="Coverage gaps"
            empty="Every department meets its minimum coverage this week."
            items={data.gaps.slice(0, 4).map(
              (gap) =>
                `${formatDayLabel(gap.date)} · ${gap.department} ${formatTime(gap.startTime)}–${formatTime(gap.endTime)} · ${gap.scheduled} of ${gap.required}`,
            )}
            tone="bad"
          />
          <AlertCard
            title="Overtime risks"
            empty="No one is scheduled over 40 hours this week."
            items={data.overtimeRisks.map(
              (risk) => `${risk.employeeName} · ${hoursLabel(risk.hours)} scheduled`,
            )}
            tone="warn"
          />
        </div>
      ) : null}

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {data?.days.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setDay(item)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${
              day === item ? "bg-pine text-white" : "border border-line bg-card text-ink"
            }`}
          >
            {formatDayLabel(item)}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:hidden">
        {data?.departments.filter((department) => teamView || data.employees.some((employee) => employee.departmentId === department.id)).map((department) => {
          const people = data.employees.filter((employee) => employee.departmentId === department.id);
          return (
            <section key={department.id} className="rounded-3xl border border-line bg-card p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: department.color }} />
                <h2 className="font-medium">{department.name}</h2>
              </div>
              <div className="grid gap-3">
                {people.map((employee) => {
                  const shifts = employee.shifts.filter((shift) => shift.date === day);
                  return (
                    <article key={employee.id} className="rounded-2xl bg-paper px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">
                            {employee.firstName} {employee.lastName}
                          </p>
                          <p className="text-xs text-muted">
                            {employee.role} · {hoursLabel(employee.scheduledHours)} this week
                          </p>
                        </div>
                        {employee.scheduledHours > 40 ? <Badge tone="warn">OT risk</Badge> : null}
                      </div>
                      <div className="mt-2 grid gap-2">
                        {shifts.length === 0 ? (
                          <p className="text-sm text-muted">Off</p>
                        ) : (
                          shifts.map((shift) => (
                            <button
                              key={shift.id}
                              type="button"
                              onClick={() => {
                                if (!manager) return;
                                setDraft({
                                  id: shift.id,
                                  employeeId: shift.employeeId,
                                  date: shift.date,
                                  startTime: shift.startTime,
                                  endTime: shift.endTime,
                                  notes: shift.notes,
                                });
                              }}
                              className="rounded-xl bg-white px-3 py-2 text-left text-sm"
                            >
                              {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                              {shift.notes ? <span className="mt-1 block text-xs text-muted">{shift.notes}</span> : null}
                            </button>
                          ))
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-3xl border border-line bg-card lg:block">
        <table className="min-w-[980px] w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3 font-medium">Employee</th>
              {data?.days.map((item) => (
                <th key={item} className="px-2 py-3 font-medium">
                  {formatDayLabel(item)}
                </th>
              ))}
              <th className="px-3 py-3 font-medium">Hours</th>
            </tr>
          </thead>
          <tbody>
            {data?.departments.filter((department) => teamView || data.employees.some((employee) => employee.departmentId === department.id)).map((department) => (
              <DepartmentRows
                key={department.id}
                department={department}
                employees={data.employees.filter((employee) => employee.departmentId === department.id)}
                days={data.days}
                onEdit={(shift) => {
                  if (!manager) return;
                  setDraft({
                    id: shift.id,
                    employeeId: shift.employeeId,
                    date: shift.date,
                    startTime: shift.startTime,
                    endTime: shift.endTime,
                    notes: shift.notes,
                  });
                }}
                canEdit={manager}
                onAdd={(employeeId, date) => {
                  if (!manager) return;
                  setDraft(emptyDraft(employeeId, date));
                }}
              />
            ))}
          </tbody>
        </table>
      </div>

      {draft ? (
        <Modal title={draft.id ? "Edit shift" : "Add shift"} onClose={() => setDraft(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveDraft();
            }}
          >
            <Field label="Employee">
              <select
                className={inputClass}
                value={draft.employeeId}
                onChange={(event) => setDraft({ ...draft, employeeId: Number(event.target.value) })}
              >
                {activeEmployees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.firstName} {employee.lastName} · {employee.departmentName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input
                className={inputClass}
                type="date"
                value={draft.date}
                onChange={(event) => setDraft({ ...draft, date: event.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start">
                <input
                  className={inputClass}
                  type="time"
                  value={draft.startTime}
                  onChange={(event) => setDraft({ ...draft, startTime: event.target.value })}
                />
              </Field>
              <Field label="End">
                <input
                  className={inputClass}
                  type="time"
                  value={draft.endTime}
                  onChange={(event) => setDraft({ ...draft, endTime: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Notes">
              <textarea
                className={`${inputClass} min-h-24 py-2`}
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              />
            </Field>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>
                {draft.id ? "Save shift" : "Create shift"}
              </Button>
              {draft.id ? (
                <Button variant="danger" onClick={() => void removeShift()} disabled={saving}>
                  Delete
                </Button>
              ) : null}
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function AlertCard({
  title,
  items,
  empty,
  tone,
}: {
  title: string;
  items: string[];
  empty: string;
  tone: "bad" | "warn";
}) {
  return (
    <section className="rounded-3xl border border-line bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium">{title}</h2>
        <Badge tone={items.length ? tone : "good"}>{items.length ? items.length : "Clear"}</Badge>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="grid gap-1.5 text-sm text-ink">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DepartmentRows({
  department,
  employees,
  days,
  canEdit,
  onEdit,
  onAdd,
}: {
  department: Department;
  employees: StaffRow[];
  days: string[];
  canEdit: boolean;
  onEdit: (shift: Shift) => void;
  onAdd: (employeeId: number, date: string) => void;
}) {
  return (
    <>
      <tr className="bg-paper">
        <td colSpan={days.length + 2} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
          {department.name}
        </td>
      </tr>
      {employees.map((employee) => (
        <tr key={employee.id} className="border-t border-line align-top">
          <td className="px-4 py-3">
            <p className="font-medium">
              {employee.firstName} {employee.lastName}
            </p>
            <p className="text-xs text-muted">{employee.role}</p>
          </td>
          {days.map((date) => {
            const shifts = employee.shifts.filter((shift) => shift.date === date);
            return (
              <td key={date} className="px-2 py-2">
                <div className="grid gap-1">
                  {shifts.map((shift) => (
                    <button
                      key={shift.id}
                      type="button"
                      onClick={() => onEdit(shift)}
                      className="rounded-xl px-2 py-1.5 text-left text-xs text-white"
                      style={{ background: department.color }}
                    >
                      {formatTime(shift.startTime)}
                      <span className="block opacity-80">{formatTime(shift.endTime)}</span>
                    </button>
                  ))}
                  {canEdit && employee.status === "active" ? (
                    <button
                      type="button"
                      onClick={() => onAdd(employee.id, date)}
                      className="rounded-xl border border-dashed border-line px-2 py-1 text-xs text-muted"
                    >
                      Add
                    </button>
                  ) : employee.status !== "active" ? (
                    <span className="text-xs text-muted">On leave</span>
                  ) : null}
                </div>
              </td>
            );
          })}
          <td className="px-3 py-3 font-medium">
            {hoursLabel(employee.scheduledHours)}
            {employee.scheduledHours > 40 ? (
              <span className="mt-1 block">
                <Badge tone="warn">OT</Badge>
              </span>
            ) : null}
          </td>
        </tr>
      ))}
    </>
  );
}
