"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { ClockInTimesheetReview } from "@/components/ClockInTimesheetReview";
import { TimesheetAttestation } from "@/components/TimesheetAttestation";
import { useClockPunch } from "@/components/useClockPunch";
import { Badge, Button } from "@/components/ui";
import { api } from "@/lib/api";
import { latestChangelogEntry } from "@/lib/changelog";
import { formatLiveClock, punchTypeLabel } from "@/lib/clock-format";
import type { ClockHomePayload, ClockMessage } from "@/lib/clock-types";
import { formatDayLabel, formatTime } from "@/lib/dates";

const WHATS_NEW_KEY = "blossom_whats_new_seen";

function statusCopy(state: ClockHomePayload["state"]): { label: string; tone: "good" | "warn" | "neutral"; on: boolean } {
  if (!state) return { label: "Clocked out", tone: "neutral", on: false };
  if (state.onMeal) return { label: "On meal", tone: "warn", on: true };
  if (state.onBreak) return { label: "On break", tone: "warn", on: true };
  if (state.clockedIn) return { label: "Clocked in", tone: "good", on: true };
  return { label: "Clocked out", tone: "neutral", on: false };
}

function lastPunchCopy(timestamp: string | null | undefined, punchType: string | null | undefined, timeZone: string): string {
  if (!timestamp || !punchType) return "No punches recorded yet.";
  const date = new Date(timestamp.includes("T") ? timestamp : `${timestamp.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "No punches recorded yet.";
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || "America/Chicago",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || "America/Chicago",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${punchTypeLabel(punchType)} · ${day} at ${time}`;
}

export function ClockDesk() {
  const access = useAccess();
  const [home, setHome] = useState<ClockHomePayload | null>(null);
  const [homeError, setHomeError] = useState("");
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [whatsNewUnread, setWhatsNewUnread] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const loadHome = useCallback(() => {
    api<ClockHomePayload>("/api/clock")
      .then((result) => {
        setHome(result);
        setHomeError("");
      })
      .catch((err: unknown) => {
        setHomeError(err instanceof Error ? err.message : "Could not load the clock.");
      });
  }, []);

  const clock = useClockPunch(loadHome);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const latest = latestChangelogEntry();
    if (!latest) {
      setWhatsNewUnread(false);
      return;
    }
    try {
      setWhatsNewUnread(window.localStorage.getItem(WHATS_NEW_KEY) !== latest.id);
    } catch {
      setWhatsNewUnread(false);
    }
  }, []);

  const timezone = home?.timezone || clock.timezone;
  const liveTime = formatLiveClock(now, timezone);
  const greetingName = home?.employee?.name || access.name || "there";
  const punchStatus = home?.state ?? (clock.state
    ? {
        lastPunch: clock.state.lastPunch,
        lastPunchAt: clock.state.lastPunchAt,
        clockedIn: clock.state.clockedIn,
        onMeal: clock.state.onMeal,
        onBreak: clock.state.onBreak,
      }
    : null);
  const status = statusCopy(punchStatus);
  const lastPunch = lastPunchCopy(home?.state?.lastPunchAt ?? clock.state?.lastPunchAt, home?.state?.lastPunch ?? clock.state?.lastPunch, timezone);
  const latest = latestChangelogEntry();

  const notices = useMemo(() => {
    const items: ClockMessage[] = [...(home?.messages ?? [])];
    if (whatsNewUnread && latest) {
      items.unshift({
        id: `whats-new-${latest.id}`,
        title: latest.title,
        detail: "A Blossom Payroll update is ready to read.",
        href: "/whats-new",
      });
    }
    return items;
  }, [home?.messages, latest, whatsNewUnread]);

  const canClockIn = Boolean(clock.linkedToEmployee && clock.state && !status.on && !clock.busy);
  const canClockOut = Boolean(clock.linkedToEmployee && clock.state?.clockedIn && !clock.state.onMeal && !clock.state.onBreak && !clock.busy);
  const punchState = home?.state ?? clock.state;

  return (
    <div className="mx-auto grid max-w-3xl gap-3 lg:gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Time clock</p>
          <h1 className="mt-1 font-display text-2xl leading-tight text-pine-deep lg:text-4xl">Welcome, {greetingName}</h1>
          <p className="mt-1 hidden text-sm leading-6 text-muted sm:block">
            {home?.employee
              ? `${home.employee.role}${home.employee.departmentName ? ` · ${home.employee.departmentName}` : ""}. Clock in, take meals and breaks, and review today's shift.`
              : "Clock in, take meals and breaks, and review today's punches."}
          </p>
        </div>
        <div className="shrink-0 rounded-2xl border border-line bg-card px-3 py-2 text-right lg:rounded-3xl lg:px-4 lg:py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-copper lg:text-xs lg:tracking-[0.16em]">Company time</p>
          <p className="font-display text-xl text-pine-deep lg:text-3xl" aria-live="polite">
            {liveTime}
          </p>
        </div>
      </div>
      {home?.employee ? (
        <p className="-mt-3 text-sm">
          <EmployeeNameButton employeeId={home.employee.id}>Open pay breakdown</EmployeeNameButton>
        </p>
      ) : null}

      {homeError ? <p className="text-sm text-alert">{homeError}</p> : null}

      <section className="rounded-3xl border border-line bg-card p-3.5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Current status</p>
            <h2 className="mt-1 font-display text-2xl text-pine-deep">{status.label}</h2>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>

        {clock.geofenceRequired && clock.linkedToEmployee ? (
          <div className="mt-3 rounded-2xl bg-paper p-2.5 text-xs leading-snug lg:p-3 lg:text-sm lg:leading-6">
            <p>
              GPS is recorded at clock-in and clock-out for attendance. Pay, schedules, and policies do not use location.
            </p>
            {!clock.gpsNoticeAcknowledged ? (
              <label className="mt-2 flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  onChange={(event) => {
                    if (event.target.checked) {
                      void clock.acknowledgeGpsNotice().catch((err: unknown) =>
                        clock.setError(err instanceof Error ? err.message : "Could not save the location notice."),
                      );
                    }
                  }}
                />
                I understand that GPS coordinates are recorded at punch time for attendance verification.
              </label>
            ) : (
              <p className="mt-2 text-xs text-muted">Location notice acknowledged.</p>
            )}
          </div>
        ) : null}

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <Button
            variant="clockIn"
            className="min-h-14 text-base"
            disabled={!canClockIn}
            onClick={() => setReviewOpen(true)}
          >
            {clock.busy && !status.on ? "Clocking in…" : "Clock in"}
          </Button>
          <Button
            variant="clockOut"
            className="min-h-14 text-base"
            disabled={!canClockOut}
            onClick={() => void clock.punch("clock_out")}
          >
            {clock.busy && status.on ? "Clocking out…" : "Clock out"}
          </Button>
        </div>
        <p className="mt-3 text-sm text-muted">Last punch: {lastPunch}</p>
        {clock.mealCopy ? <p className="mt-2 text-sm text-muted">{clock.mealCopy}</p> : null}
        {clock.locationNote ? <p className="mt-2 text-sm text-muted">{clock.locationNote}</p> : null}
        {clock.error ? <p className="mt-2 text-sm text-alert">{clock.error}</p> : null}

        {clock.linkedToEmployee ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={clock.busy || !punchState?.clockedIn || Boolean(punchState?.onMeal)} onClick={() => void clock.punch("meal_start")}>
              Start meal
            </Button>
            <Button variant="secondary" disabled={clock.busy || !punchState?.onMeal} onClick={() => void clock.punch("meal_end")}>
              End meal
            </Button>
            <Button variant="secondary" disabled={clock.busy || !punchState?.clockedIn || Boolean(punchState?.onBreak)} onClick={() => void clock.punch("break_start")}>
              Start break
            </Button>
            <Button variant="secondary" disabled={clock.busy || !punchState?.onBreak} onClick={() => void clock.punch("break_end")}>
              End break
            </Button>
          </div>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-3xl border border-line bg-card">
        <button
          type="button"
          className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
          aria-expanded={noticesOpen}
          onClick={() => setNoticesOpen((open) => !open)}
        >
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Notices and updates</span>
            <span className="mt-0.5 block text-sm text-muted">
              {notices.length === 0
                ? "You are caught up."
                : `${notices.length} ${notices.length === 1 ? "item needs" : "items need"} a look`}
            </span>
            <Link href="/notifications" className="mt-1 inline-flex text-sm font-medium text-pine" onClick={(event) => event.stopPropagation()}>
              Open inbox
            </Link>
          </span>
          <ChevronRight size={20} className={`shrink-0 text-muted transition ${noticesOpen ? "rotate-90" : ""}`} />
        </button>
        {noticesOpen ? (
          <div className="border-t border-line px-4 py-3">
            {notices.length === 0 ? (
              <p className="text-sm text-muted">Alerts, document acknowledgments, PTO decisions, shift-board updates, and What&apos;s new notices will show up here.</p>
            ) : (
              <ul className="grid gap-2">
                {notices.map((notice) => (
                  <li key={notice.id}>
                    <Link href={notice.href} className="block rounded-2xl bg-paper px-3 py-3">
                      <p className="font-medium text-pine-deep">{notice.title}</p>
                      <p className="text-sm text-muted">{notice.detail}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-card p-3.5 lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Today</p>
            <h2 className="mt-1 whitespace-nowrap font-display text-lg text-pine-deep lg:text-2xl">
              {home ? formatDayLabel(home.today) : "Today's shift"}
            </h2>
          </div>
          <Link href="/schedule" className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-medium text-pine">
            Open schedule
          </Link>
        </div>
        {home?.dayLabel ? (
          <div className="mt-3">
            <Badge tone="warn">{home.dayLabel}</Badge>
          </div>
        ) : null}
        {home?.shifts.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {home.shifts.map((shift) => (
              <Badge key={shift.id} tone="pine">
                {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">
            {clock.linkedToEmployee ? "No shift scheduled today." : "Link an employee record to see today's schedule."}
          </p>
        )}

        {home?.segments.length ? (
          <ol className="mt-4 grid gap-2">
            {home.segments.map((segment, index) => (
              <li key={`${segment.shiftId}-${segment.activity}-${segment.startTime}-${index}`} className="rounded-2xl bg-paper px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {formatTime(segment.startTime)} – {formatTime(segment.endTime)}
                  </p>
                  <Badge tone={segment.activity === "MEAL" ? "warn" : "pine"}>{segment.activity === "MEAL" ? "Meal" : "Work"}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {segment.role || "Role not set"}
                  {segment.departmentName ? ` · ${segment.departmentName}` : ""}
                </p>
                {segment.notes ? <p className="mt-1 text-sm text-muted">{segment.notes}</p> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-card p-3.5 lg:p-6">
        <h2 className="mb-3 font-medium">Today&apos;s punches</h2>
        {!clock.linkedToEmployee ? <p className="text-sm text-muted">Punches appear here after this sign-in is linked to an employee record.</p> : null}
        {clock.linkedToEmployee && (home?.punches.length ?? 0) === 0 ? <p className="text-sm text-muted">No punches yet today.</p> : null}
        <ul className="grid gap-2 text-sm">
          {(home?.punches ?? []).map((punch) => (
            <li key={`${punch.type}-${punch.at}`} className="rounded-2xl bg-paper px-3 py-2">
              {punchTypeLabel(punch.type)} · {punch.at}
            </li>
          ))}
        </ul>
      </section>

      {clock.linkedToEmployee ? <TimesheetAttestation /> : null}

      <ClockInTimesheetReview
        open={reviewOpen}
        busy={clock.busy}
        onClose={() => setReviewOpen(false)}
        onSubmit={async (decision, denialReason) => {
          const ok = await clock.punch("clock_in", { timesheetDecision: decision, denialReason });
          if (ok) setReviewOpen(false);
        }}
      />
    </div>
  );
}
