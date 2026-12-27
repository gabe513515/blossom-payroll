"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Filter, Plus, RefreshCw } from "lucide-react";
import { api, hoursLabel } from "@/lib/api";
import { formatWeekSpan, holidayLabel, segmentsForShift } from "@/lib/clock-format";
import { addDays, businessToday, formatDayLabel, formatRange, formatTime, hoursBetween, startOfWeek } from "@/lib/dates";
import type { CoverageGap, Department, Employee, OvertimeRisk, Shift } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { TeamScheduleMatrix } from "@/components/TeamScheduleMatrix";
import { TimesheetManagerViews, TimesheetManagerViewTabs, type TimesheetManagerDesk } from "@/components/TimesheetManagerViews";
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
  coverageRules?: Array<{ department: string; start: string; end: string; min: number }>;
  timeOff?: Array<{ employeeId: number; startsOn: string; endsOn: string }>;
  scheduleChangeInbox?: {
    unreadCount: number;
    alerts: Array<{ id: number; employeeName?: string; detail: string; read: boolean; createdAt: string }>;
  };
};

type Draft = {
  id?: number;
  employeeId: number;
  date: string;
  startTime: string;
  endTime: string;
  notes: string;
  reason: string;
  shiftType: "standard" | "on_call";
};

type MealRules = {
  mealBreakMinutes: number;
  mealRequiredAfterHours: number;
  mealPaid: boolean;
};

function weekCoverage(schedule: ScheduleResponse | null) {
  if (!schedule) return null;
  const rules = schedule.coverageRules ?? [];
  const requiredHours = schedule.days.length * rules.reduce((daySum, rule) => daySum + rule.min * hoursBetween(rule.start, rule.end), 0);
  const scheduledHours = schedule.shifts
    .filter((shift) => shift.status !== "absent" && shift.status !== "cancelled")
    .reduce((sum, shift) => sum + hoursBetween(shift.startTime, shift.endTime), 0);
  const percent = requiredHours > 0 ? Math.round((scheduledHours / requiredHours) * 100) : 100;
  const status = percent < 100 ? "Under" : percent > 115 ? "Over" : "On Target";
  return {
    percent,
    scheduledHours: Math.round(scheduledHours * 10) / 10,
    requiredHours: Math.round(requiredHours * 10) / 10,
    status,
  };
}

const emptyDraft = (employeeId: number, date: string): Draft => ({
  employeeId,
  date,
  startTime: "09:00",
  endTime: "17:00",
  notes: "",
  reason: "Operational Need",
  shiftType: "standard",
});

export default function SchedulePage() {
  const access = useAccess();
  const manager = access.level === "manager" || access.role === "manager" || access.role === "admin" || access.role === "specialist";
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
  const [search, setSearch] = useState("");
  const [scheduledOnly, setScheduledOnly] = useState(false);
  const [mealRules, setMealRules] = useState<MealRules>({ mealBreakMinutes: 30, mealRequiredAfterHours: 6, mealPaid: false });
  const [board, setBoard] = useState<{
    settings: { enabled: boolean };
    openDrops: Array<{ id: number; shiftId: number; fromEmployeeName: string; shiftDate: string; startTime: string; endTime: string; fromEmployeeId: number }>;
    pendingSwaps: Array<{ id: number; fromEmployeeName: string; toEmployeeName: string; status: string; toEmployeeId: number | null }>;
    responsibilityNotice: string;
    openShifts?: Array<{ id: number; departmentName: string; date: string; startTime: string; endTime: string; status: string; shiftType: string }>;
    reviews?: Array<{ id: number; employeeName: string; kind: string; status: string; violations: string[] }>;
  } | null>(null);
  const [managerView, setManagerView] = useState<"matrix" | "staffing" | "billboard" | "forecast" | "audit">("matrix");
  const [desk, setDesk] = useState<TimesheetManagerDesk | null>(null);
  const [claimNote, setClaimNote] = useState("");
  const [autoPreview, setAutoPreview] = useState<{
    assignments: Array<{ employeeName: string; departmentName: string; date: string; startTime: string; endTime: string }>;
    coverageImprovement: number;
    hoursAdded: number;
  } | null>(null);
  const [busyAction, setBusyAction] = useState("");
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
      if (manager) {
        const managerDesk = await api<TimesheetManagerDesk>(`/api/schedule/workforce?week=${nextWeek}`).catch(() => null);
        setDesk(managerDesk);
      }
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
  const coverage = useMemo(() => weekCoverage(teamData), [teamData]);

  async function copyPreviousWeek() {
    setBusyAction("copy");
    try {
      await api("/api/schedule/workforce", {
        method: "POST",
        body: JSON.stringify({ action: "copy-week", weekStart: week }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy last week.");
    } finally {
      setBusyAction("");
    }
  }

  async function previewAutoAssign() {
    setBusyAction("auto");
    try {
      const preview = await api<{
        assignments: Array<{ employeeName: string; departmentName: string; date: string; startTime: string; endTime: string }>;
        coverageImprovement: number;
        hoursAdded: number;
      }>("/api/schedule/workforce", {
        method: "POST",
        body: JSON.stringify({ action: "auto-preview", weekStart: week, allowCrossTeam: true }),
      });
      setAutoPreview(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview auto-assign.");
    } finally {
      setBusyAction("");
    }
  }

  async function claimOpenShift(openShiftId: number) {
    try {
      const result = await api<{ status: string; violations: string[] }>("/api/schedule/workforce", {
        method: "POST",
        body: JSON.stringify({ action: "claim", openShiftId }),
      });
      setClaimNote(
        result.status === "pending_review"
          ? `Claim sent for manager approval: ${result.violations.join(" ")}`
          : "Shift claimed.",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not claim the shift.");
    }
  }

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
    <div className={`flex flex-col ${tab === "team" ? "mx-auto max-w-[1400px]" : "mx-auto max-w-3xl"}`}>
      <div className="mb-3 md:hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-copper">Scheduling</p>
            <h1 className="mt-0.5 font-display text-[1.65rem] leading-tight text-pine-deep">
              {tab === "team" ? (manager ? "Timesheet Manager" : "Team schedule") : "My schedule"}
            </h1>
          </div>
          {manager && coverage ? (
            <div
              className={`shrink-0 rounded-2xl border px-2.5 py-1.5 text-right shadow-sm ${
                coverage.status === "Under"
                  ? "border-[#c9daf8] bg-[#eef4ff]"
                  : coverage.status === "Over"
                    ? "border-[#c9daf8] bg-white"
                    : "border-[#b7e0cc] bg-[#eef8f3]"
              }`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Coverage</p>
              <p className="font-display text-xl leading-none text-pine-deep">
                {coverage.percent}%
                <span className="ml-1 align-middle text-[11px] font-sans font-semibold text-muted">{coverage.status}</span>
              </p>
              <p className="mt-0.5 text-[10px] leading-tight text-muted">
                {hoursLabel(coverage.scheduledHours)} / {hoursLabel(coverage.requiredHours)}
              </p>
            </div>
          ) : null}
        </div>
        {manager ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs leading-5 text-muted">Tap an empty day to add a shift.</p>
            <Button onClick={() => setDraft(emptyDraft(activeEmployees[0]?.id ?? 1, today))}>
              <Plus size={16} />
              Add shift
            </Button>
          </div>
        ) : (
          <p className="mt-1 text-xs leading-5 text-muted">See the week and open a shift for details.</p>
        )}
      </div>
      <div className="hidden md:block">
      <PageHeader
        eyebrow="Scheduling"
        title={tab === "team" ? (manager ? "Timesheet Manager" : "Team schedule") : "My schedule"}
        description={
          manager
            ? "Click an empty day to add a shift. Open a shift to edit, reassign, or remove it."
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
      </div>
      <ErrorBanner message={error} />

      {manager && coverage ? (
        <div className="sticky top-3 z-30 mb-4 hidden justify-end md:flex">
          <div
            className={`min-w-[168px] rounded-3xl border px-4 py-2 text-right shadow-sm ${
              coverage.status === "Under"
                ? "border-[#c9daf8] bg-[#eef4ff]"
                : coverage.status === "Over"
                  ? "border-[#c9daf8] bg-white"
                  : "border-[#b7e0cc] bg-[#eef8f3]"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Coverage</p>
            <p className="font-display text-3xl leading-none text-pine-deep">{coverage.percent}%</p>
            <p className="mt-1 text-xs text-muted">
              {hoursLabel(coverage.scheduledHours)} scheduled / {hoursLabel(coverage.requiredHours)} required
            </p>
            <div className="mt-1 flex justify-end">
              <Badge tone={coverage.status === "Under" ? "bad" : coverage.status === "Over" ? "warn" : "good"}>
                {coverage.status}
              </Badge>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mb-3 grid grid-cols-2 gap-1 rounded-full border border-line bg-card p-1 md:hidden">
        <button
          type="button"
          onClick={() => setTab("mine")}
          className={`min-h-10 rounded-full px-3 text-sm ${tab === "mine" ? "bg-pine text-white" : "text-ink"}`}
        >
          My schedule
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={`min-h-10 rounded-full px-3 text-sm ${tab === "team" ? "bg-pine text-white" : "text-ink"}`}
        >
          {manager ? "Timesheet Manager" : "Team schedule"}
        </button>
      </div>

      <div className="mb-4 hidden flex-wrap gap-2 md:flex">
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
          {manager ? "Timesheet Manager" : "Team schedule"}
        </button>
      </div>

      <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-line bg-card px-2 py-2 md:mb-4 md:gap-3 md:rounded-3xl md:px-3 md:py-3">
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

      {manager && tab === "team" ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busyAction !== ""}
            onClick={() => void copyPreviousWeek()}
          >
            {busyAction === "copy" ? "Copying…" : "Copy previous week"}
          </Button>
          <Button
            variant="secondary"
            disabled={busyAction !== ""}
            onClick={() => void previewAutoAssign()}
          >
            {busyAction === "auto" ? "Checking coverage…" : "Auto-assign"}
          </Button>
        </div>
      ) : null}

      <section className="mb-3 flex flex-nowrap items-center justify-between gap-2 rounded-2xl border border-line bg-card px-3 py-2 md:mb-4 md:flex-wrap md:gap-3 md:rounded-3xl md:p-4">
        <div>
          <p className="truncate font-medium text-ink">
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
        <div className="flex shrink-0 flex-nowrap gap-1.5">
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
            <>
              <Field label="Search employees">
                <input className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or role" />
              </Field>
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
            </>
          ) : (
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={scheduledOnly} onChange={(event) => setScheduledOnly(event.target.checked)} />
              Show only days with a shift
            </label>
          )}
        </section>
      ) : null}

      {tab === "mine" && board ? (
        <section className="mb-4 rounded-3xl border border-line bg-card p-4">
          <h2 className="font-medium">Shift Billboard</h2>
          <p className="mt-2 text-sm text-muted">Claim an open shift, or post one of your shifts to swap or give away.</p>
          {claimNote ? <p className="mt-2 text-sm text-alert">{claimNote}</p> : null}
          {(board.openShifts ?? []).filter((shift) => shift.status === "open").length === 0 ? (
            <p className="mt-2 text-sm text-muted">No manager-posted open shifts right now.</p>
          ) : null}
          {(board.openShifts ?? [])
            .filter((shift) => shift.status === "open")
            .map((shift) => (
              <div key={shift.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
                <span>
                  {shift.departmentName} · {formatDayLabel(shift.date)} {formatTime(shift.startTime)}–{formatTime(shift.endTime)}
                  {shift.shiftType === "on_call" ? " · On-Call" : ""}
                </span>
                {access.employeeId ? (
                  <Button onClick={() => void claimOpenShift(shift.id)}>Claim shift</Button>
                ) : null}
              </div>
            ))}
          {(board.reviews ?? []).length > 0 ? (
            <div className="mt-3">
              <h3 className="font-medium">Waiting for manager approval</h3>
              {(board.reviews ?? []).map((review) => (
                <p key={review.id} className="mt-1 text-sm text-alert">
                  {review.employeeName}: {review.violations.join(" ")}
                </p>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "mine" && board?.settings.enabled ? (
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

      {tab === "team" && manager && (teamData?.scheduleChangeInbox?.unreadCount ?? 0) > 0 ? (
        <section className="mb-4 rounded-3xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium text-pine-deep">Employee Schedule Change inbox</h2>
            <Badge tone="warn">{teamData?.scheduleChangeInbox?.unreadCount} unread</Badge>
          </div>
          <ul className="mt-3 grid gap-2 text-sm">
            {(teamData?.scheduleChangeInbox?.alerts ?? [])
              .filter((alert) => !alert.read)
              .slice(0, 8)
              .map((alert) => (
                <li key={alert.id} className="rounded-2xl bg-paper px-3 py-2">
                  <p className="font-medium text-pine-deep">{alert.employeeName ?? "Employee"}</p>
                  <p className="text-muted">{alert.detail}</p>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {tab === "team" && manager ? <TimesheetManagerViewTabs view={managerView} onChange={setManagerView} /> : null}

      {tab === "team" && manager && managerView !== "matrix" && desk ? (
        <TimesheetManagerViews
          view={managerView}
          desk={desk}
          week={week}
          onReload={() => load()}
          onError={setError}
        />
      ) : null}

      {tab === "team" && manager && managerView === "matrix" && desk?.templates[0] ? (
        <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-card p-4 max-md:order-2">
          <div>
            <p className="font-medium text-pine-deep">Rotation templates</p>
            <p className="text-sm text-muted">Apply {desk.templates[0].name} to the visible Front of House team for this week.</p>
          </div>
          <Button
            variant="secondary"
            onClick={() =>
              void api("/api/schedule/workforce", {
                method: "POST",
                body: JSON.stringify({
                  action: "rotation",
                  templateId: desk.templates[0].id,
                  employeeIds: (teamData?.employees ?? []).filter((employee) => employee.departmentName === "Front of House" && employee.status === "active").map((employee) => employee.id),
                  weekStart: week,
                  reason: "Operational Need",
                }),
              })
                .then(() => load())
                .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not apply the rotation."))
            }
          >
            Apply rotation
          </Button>
        </section>
      ) : null}

      {tab === "team" && source && (!manager || managerView === "matrix") ? (
        <div className="max-md:order-1">
        <TeamScheduleMatrix
          days={source.days}
          employees={source.employees.filter((employee) => {
            const matchesDepartment = departmentId === "all" || String(employee.departmentId) === departmentId;
            const haystack = `${employee.firstName} ${employee.lastName} ${employee.role}`.toLowerCase();
            return matchesDepartment && haystack.includes(search.trim().toLowerCase());
          })}
          departments={source.departments.filter((department) => departmentId === "all" || String(department.id) === departmentId)}
          gaps={source.gaps}
          timeOff={source.timeOff ?? []}
          coverageRules={source.coverageRules ?? []}
          canEdit={manager}
          today={today}
          onOpenShift={(shift) => {
            if (!manager) {
              setDetail(shift);
              return;
            }
            setDraft({
              id: shift.id,
              employeeId: shift.employeeId,
              date: shift.date,
              startTime: shift.startTime,
              endTime: shift.endTime,
              notes: shift.notes,
              reason: "Operational Need",
              shiftType: shift.shiftType === "on_call" ? "on_call" : "standard",
            });
          }}
          onAddShift={(employeeId, date) => setDraft(emptyDraft(employeeId, date))}
        />
        </div>
      ) : null}

      <section className={`grid gap-3 ${tab === "team" ? "hidden" : ""}`}>
        {(source?.days ?? []).map((date) => {
          const holiday = holidayLabel(date);
          const isToday = date === today;
          if (tab === "mine") {
            const shifts = (myEmployee?.shifts ?? source?.shifts.filter((shift) => shift.employeeId === access.employeeId) ?? []).filter(
              (shift) => shift.date === date,
            );
            if (scheduledOnly && shifts.length === 0) return null;
            return (
              <article key={date} className={`rounded-3xl border border-line bg-card p-3.5 lg:p-5 ${isToday ? "ring-2 ring-pine/30" : ""}`}>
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
                    reason: "Operational Need",
                    shiftType: detail.shiftType === "on_call" ? "on_call" : "standard",
                  });
                  setDetail(null);
                }}
              >
                Edit shift
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  void api("/api/schedule/workforce", {
                    method: "POST",
                    body: JSON.stringify({ action: "absence", shiftId: detail.id, fill: "billboard", reason: "Unplanned Absence" }),
                  })
                    .then(() => {
                      setDetail(null);
                      return load();
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not mark the absence."))
                }
              >
                Mark absent and post
              </Button>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {autoPreview ? (
        <Modal title="Auto-assign preview" onClose={() => setAutoPreview(null)}>
          <p className="text-sm text-muted">
            Coverage improves by {autoPreview.coverageImprovement}% and adds {hoursLabel(autoPreview.hoursAdded)}.
          </p>
          {autoPreview.assignments.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No open coverage gaps could be filled with the current rules.</p>
          ) : (
            <ul className="mt-3 grid gap-2 text-sm">
              {autoPreview.assignments.map((row) => (
                <li key={`${row.employeeName}-${row.date}-${row.startTime}`}>
                  {row.employeeName} · {row.departmentName} · {formatDayLabel(row.date)} {formatTime(row.startTime)}–{formatTime(row.endTime)}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2">
            <Button
              disabled={busyAction !== "" || autoPreview.assignments.length === 0}
              onClick={() => {
                setBusyAction("apply");
                void api("/api/schedule/workforce", {
                  method: "POST",
                  body: JSON.stringify({ action: "auto-apply", weekStart: week, allowCrossTeam: true, reason: "Operational Need" }),
                })
                  .then(() => {
                    setAutoPreview(null);
                    return load();
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not apply auto-assign."))
                  .finally(() => setBusyAction(""));
              }}
            >
              Apply assignments
            </Button>
            <Button variant="secondary" onClick={() => setAutoPreview(null)}>
              Cancel
            </Button>
          </div>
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
            <div>
              <p className="mb-2 text-sm font-medium text-ink">Common shifts</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "Morning 6a–2p", startTime: "06:00", endTime: "14:00" },
                  { label: "Mid 10a–6p", startTime: "10:00", endTime: "18:00" },
                  { label: "Evening 2p–10p", startTime: "14:00", endTime: "22:00" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDraft({ ...draft, startTime: preset.startTime, endTime: preset.endTime })}
                    className={`min-h-11 rounded-full px-3 text-sm ${
                      draft.startTime === preset.startTime && draft.endTime === preset.endTime
                        ? "bg-pine text-white"
                        : "border border-line bg-card text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <span className="inline-flex min-h-11 items-center rounded-full border border-line px-3 text-sm text-muted">
                  Custom times below
                </span>
              </div>
            </div>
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
            <Field label="Shift type">
              <select
                className={inputClass}
                value={draft.shiftType}
                onChange={(event) => setDraft({ ...draft, shiftType: event.target.value === "on_call" ? "on_call" : "standard" })}
              >
                <option value="standard">Standard</option>
                <option value="on_call">On-Call</option>
              </select>
            </Field>
            <Field label="Change reason">
              <select className={inputClass} value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })}>
                <option>Operational Need</option>
                <option>Demand Spike</option>
                <option>Unplanned Absence</option>
                <option>Employee Requested</option>
              </select>
            </Field>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>
                {draft.id ? "Save shift" : "Create shift"}
              </Button>
              {draft.id ? (
                <Button variant="danger" onClick={() => void removeShift()} disabled={saving}>
                  Remove shift
                </Button>
              ) : null}
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
