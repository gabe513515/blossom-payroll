"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Filter, Plus, RefreshCw } from "lucide-react";
import { api, hoursLabel } from "@/lib/api";
import { formatWeekSpan, holidayLabel, segmentsForShift } from "@/lib/clock-format";
import { addDays, businessToday, formatDayLabel, formatRange, formatTime, startOfWeek } from "@/lib/dates";
import type { CoverageGap, Department, Employee, OvertimeRisk, Shift } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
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

type MealRules = {
  mealBreakMinutes: number;
  mealRequiredAfterHours: number;
  mealPaid: boolean;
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
  const canSeeTeam = manager || access.role === "manager" || access.role !== "employee" || access.employeeId != null;
  const [tab, setTab] = useState<"mine" | "team">(access.role === "employee" ? "mine" : "team");
  const [week, setWeek] = useState(startOfWeek(businessToday()));
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [teamData, setTeamData] = useState<ScheduleResponse | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [detail, setDetail] = useState<Shift | null>(null);
  const [saving, setSaving] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [departmentId, setDepartmentId] = useState("all");
  const [scheduledOnly, setScheduledOnly] = useState(false);
  const [mealRules, setMealRules] = useState<MealRules>({ mealBreakMinutes: 30, mealRequiredAfterHours: 6, mealPaid: false });
  const [board, setBoard] = useState<{
    settings: { enabled: boolean };
    openDrops: Array<{ id: number; shiftId: number; fromEmployeeName: string; shiftDate: string; startTime: string; endTime: string; fromEmployeeId: number }>;
    pendingSwaps: Array<{ id: number; fromEmployeeName: string; toEmployeeName: string; status: string; toEmployeeId: number | null }>;
    responsibilityNotice: string;
  } | null>(null);
  const [dropShiftId, setDropShiftId] = useState<number | null>(null);
  const today = businessToday();

  async function load(nextWeek = week) {
    try {
      const mine = await api<ScheduleResponse>(`/api/schedule?week=${nextWeek}`);
      const team = canSeeTeam ? await api<ScheduleResponse>(`/api/schedule?week=${nextWeek}&view=team`) : mine;
      setData(mine);
      setTeamData(team);
      const shiftBoard = await api<NonNullable<typeof board>>("/api/shift-board").catch(() => null);
      setBoard(shiftBoard);
      const timekeeping = await api<{ config: MealRules }>("/api/timekeeping").catch(() => null);
      if (timekeeping?.config) {
        setMealRules({
          mealBreakMinutes: timekeeping.config.mealBreakMinutes,
          mealRequiredAfterHours: timekeeping.config.mealRequiredAfterHours,
          mealPaid: timekeeping.config.mealPaid,
        });
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the schedule.");
    }
  }

  useEffect(() => {
    void load(week);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week]);

  const source = tab === "team" ? teamData : data;
  const myEmployee =
    access.employeeId == null
      ? null
      : (data?.employees.find((employee) => employee.id === access.employeeId) ??
        teamData?.employees.find((employee) => employee.id === access.employeeId) ??
        null);
  const activeEmployees = useMemo(
    () => (teamData?.employees ?? data?.employees ?? []).filter((employee) => employee.status === "active"),
    [data, teamData],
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
      setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the shift.");
    } finally {
      setSaving(false);
    }
  }

  const headerName = tab === "mine"
    ? myEmployee
      ? `${myEmployee.firstName} ${myEmployee.lastName}`
      : access.name
    : access.companyName || "Team schedule";

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Scheduling"
        title={tab === "team" ? "Team schedule" : "My schedule"}
        description={
          manager
            ? "Review the week, open a shift for work and meal segments, and add or edit shifts."
            : "See the week, open a shift for details, and check who else is scheduled."
        }
        actions={
          manager ? (
            <Button onClick={() => setDraft(emptyDraft(activeEmployees[0]?.id ?? 1, today))}>
              <Plus size={16} />
              Add shift
            </Button>
          ) : null
        }
      />
      <ErrorBanner message={error} />

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("mine")}
          className={`min-h-11 rounded-full px-4 text-sm ${tab === "mine" ? "bg-pine text-white" : "border border-line bg-card text-ink"}`}
        >
          My schedule
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={`min-h-11 rounded-full px-4 text-sm ${tab === "team" ? "bg-pine text-white" : "border border-line bg-card text-ink"}`}
        >
          Team schedule
        </button>
      </div>

      <div className="mb-4 flex items-center justify-between gap-3 rounded-3xl border border-line bg-card px-3 py-3">
        <Button variant="secondary" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">
          <ChevronLeft size={16} />
        </Button>
        <div className="text-center">
          <p className="font-medium">{source ? formatRange(source.weekStart, source.weekEnd) : "Loading week"}</p>
          <p className="text-xs text-muted">{source ? formatWeekSpan(source.weekStart, source.weekEnd) : "Monday through Sunday"}</p>
        </div>
        <Button variant="secondary" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week">
          <ChevronRight size={16} />
        </Button>
      </div>

      <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-card p-4">
        <div>
          <p className="font-medium text-ink">
            {tab === "mine" && myEmployee ? (
              <EmployeeNameButton employeeId={myEmployee.id}>{headerName}</EmployeeNameButton>
            ) : (
              headerName
            )}
          </p>
          <p className="text-xs text-muted">
            {tab === "mine"
              ? myEmployee
                ? `${myEmployee.role} · ${myEmployee.departmentName}`
                : "No employee record linked"
              : "Everyone scheduled this week"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void load()}>
            <RefreshCw size={16} />
            Refresh
          </Button>
          <Button variant="secondary" onClick={() => setFilterOpen((open) => !open)} aria-expanded={filterOpen}>
            <Filter size={16} />
            Filter
          </Button>
        </div>
      </section>

      {filterOpen ? (
        <section className="mb-4 grid gap-3 rounded-3xl border border-line bg-card p-4">
          {tab === "team" ? (
            <Field label="Department">
              <select className={inputClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="all">All departments</option>
                {(source?.departments ?? []).map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={scheduledOnly} onChange={(event) => setScheduledOnly(event.target.checked)} />
              Show only days with a shift
            </label>
          )}
        </section>
      ) : null}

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
                        const teammate = (teamData ?? data)?.employees.find((employee) => employee.id !== access.employeeId);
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
              {(manager || access.role === "manager") && (swap.status === "pending" || swap.status === "accepted") ? (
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

      {source && tab === "team" && (manager || access.role === "manager") ? (
        <div className="mb-4 grid gap-3">
          <AlertCard
            title="Coverage gaps"
            empty="Every department meets its minimum coverage this week."
            items={source.gaps.slice(0, 4).map(
              (gap) =>
                `${formatDayLabel(gap.date)} · ${gap.department} ${formatTime(gap.startTime)}–${formatTime(gap.endTime)} · ${gap.scheduled} of ${gap.required}`,
            )}
            tone="bad"
          />
          <AlertCard
            title="Overtime risks"
            empty="No one is scheduled over 40 hours this week."
            items={source.overtimeRisks.map((risk) => `${risk.employeeName} · ${hoursLabel(risk.hours)} scheduled`)}
            tone="warn"
          />
        </div>
      ) : null}

      <section className="grid gap-3">
        {(source?.days ?? []).map((date) => {
          const holiday = holidayLabel(date);
          const isToday = date === today;
          if (tab === "mine") {
            const shifts = (myEmployee?.shifts ?? source?.shifts.filter((shift) => shift.employeeId === access.employeeId) ?? []).filter(
              (shift) => shift.date === date,
            );
            if (scheduledOnly && shifts.length === 0) return null;
            return (
              <article key={date} className={`rounded-3xl border border-line bg-card p-4 ${isToday ? "ring-2 ring-pine/30" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-pine-deep">{formatDayLabel(date)}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {isToday ? <Badge tone="pine">Today</Badge> : null}
                      {holiday ? <Badge tone="warn">{holiday}</Badge> : null}
                    </div>
                  </div>
                  {manager ? (
                    <Button variant="secondary" onClick={() => setDraft(emptyDraft(myEmployee?.id ?? activeEmployees[0]?.id ?? 1, date))}>
                      Add shift
                    </Button>
                  ) : null}
                </div>
                {shifts.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">No shift</p>
                ) : (
                  <div className="mt-3 grid gap-2">
                    {shifts.map((shift) => (
                      <button
                        key={shift.id}
                        type="button"
                        onClick={() => setDetail(shift)}
                        className="rounded-2xl bg-paper px-3 py-3 text-left"
                      >
                        <p className="font-medium text-pine-deep">
                          {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                        </p>
                        <p className="mt-1 text-sm text-muted">
                          {shift.role} · {shift.departmentName}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          }

          const people = (source?.employees ?? []).filter((employee) => departmentId === "all" || String(employee.departmentId) === departmentId);
          const dayShifts = people.flatMap((employee) => employee.shifts.filter((shift) => shift.date === date).map((shift) => ({ employee, shift })));
          return (
            <article key={date} className={`rounded-3xl border border-line bg-card p-4 ${isToday ? "ring-2 ring-pine/30" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-pine-deep">{formatDayLabel(date)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {isToday ? <Badge tone="pine">Today</Badge> : null}
                    {holiday ? <Badge tone="warn">{holiday}</Badge> : null}
                  </div>
                </div>
                {manager ? (
                  <Button variant="secondary" onClick={() => setDraft(emptyDraft(activeEmployees[0]?.id ?? 1, date))}>
                    Add shift
                  </Button>
                ) : null}
              </div>
              {dayShifts.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No shift</p>
              ) : (
                <ul className="mt-3 grid gap-2">
                  {dayShifts.map(({ employee, shift }) => (
                    <li key={shift.id} className="flex items-start justify-between gap-3 rounded-2xl bg-paper px-3 py-3">
                      <div className="min-w-0">
                        <EmployeeNameButton employeeId={employee.id}>
                          {employee.firstName} {employee.lastName}
                        </EmployeeNameButton>
                        <p className="text-xs text-muted">
                          {employee.role} · {employee.departmentName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetail(shift)}
                        className="shrink-0 text-sm font-medium text-pine-deep underline-offset-2 hover:underline"
                      >
                        {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </section>

      {detail ? (
        <Modal title="Shift details" onClose={() => setDetail(null)}>
          <p className="text-sm text-muted">
            {formatDayLabel(detail.date)} · {formatTime(detail.startTime)} – {formatTime(detail.endTime)}
            {detail.overnight ? " · overnight" : ""}
          </p>
          <p className="mt-2 text-sm">
            <EmployeeNameButton employeeId={detail.employeeId}>{detail.employeeName}</EmployeeNameButton>
          </p>
          <ol className="mt-4 grid gap-3">
            {segmentsForShift(
              {
                id: detail.id,
                date: detail.date,
                startTime: detail.startTime,
                endTime: detail.endTime,
                notes: detail.notes,
                role: detail.role,
                departmentName: detail.departmentName,
              },
              mealRules,
            ).map((segment) => (
              <li key={`${segment.activity}-${segment.startTime}`} className="rounded-2xl bg-paper px-3 py-3 text-sm">
                <p className="font-medium">
                  {formatTime(segment.startTime)} – {formatTime(segment.endTime)} · {segment.activity === "MEAL" ? "Meal" : "Work"}
                </p>
                <p className="mt-1 text-muted">
                  {segment.role || "Role not set"}
                  {segment.departmentName ? ` · ${segment.departmentName}` : ""}
                </p>
              </li>
            ))}
          </ol>
          {detail.notes ? <p className="mt-3 text-sm text-muted">{detail.notes}</p> : null}
          {manager ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  setDraft({
                    id: detail.id,
                    employeeId: detail.employeeId,
                    date: detail.date,
                    startTime: detail.startTime,
                    endTime: detail.endTime,
                    notes: detail.notes,
                  });
                  setDetail(null);
                }}
              >
                Edit shift
              </Button>
            </div>
          ) : null}
        </Modal>
      ) : null}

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
