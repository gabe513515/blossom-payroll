"use client";

import { useState } from "react";
import { ClockInTimesheetReview } from "@/components/ClockInTimesheetReview";
import { Button } from "@/components/ui";
import { useClockPunch } from "@/components/useClockPunch";

export function ClockPanel({ large = false, onPunch }: { large?: boolean; onPunch?: () => void }) {
  const clock = useClockPunch(onPunch);
  const [reviewOpen, setReviewOpen] = useState(false);

  if (!clock.state && !clock.error) return null;

  return (
    <section className="mb-5 rounded-3xl border border-line bg-card p-4">
      <h2 className="font-medium">Clock</h2>
      <p className="mt-1 text-sm text-muted">
        Punches use the server clock. Overnight shifts that end after midnight are supported. {clock.mealCopy}
      </p>
      {clock.geofenceRequired ? (
        <div className="mt-3 rounded-2xl bg-paper p-3 text-sm leading-6">
          <p>
            Location capture is on for this company. GPS coordinates are recorded at clock-in and clock-out for attendance
            verification. Location is not collected to view pay stubs, schedules, or policies.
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
      <p className="mt-2 text-sm">
        Status:{" "}
        {clock.state?.onMeal ? "On meal" : clock.state?.onBreak ? "On break" : clock.state?.clockedIn ? "Clocked in" : "Clocked out"}
      </p>
      {clock.locationNote ? <p className="mt-2 text-sm text-muted">{clock.locationNote}</p> : null}
      {clock.error ? <p className="mt-2 text-sm text-alert">{clock.error}</p> : null}
      <div className={`mt-3 flex flex-wrap gap-2 ${large ? "grid grid-cols-2" : ""}`}>
        <Button
          variant="clockIn"
          className={large ? "min-h-14 text-base" : ""}
          disabled={clock.busy || clock.onClock}
          onClick={() => setReviewOpen(true)}
        >
          Clock in
        </Button>
        <Button variant="secondary" disabled={clock.busy || !clock.state?.clockedIn || clock.state.onMeal} onClick={() => void clock.punch("meal_start")}>
          Start meal
        </Button>
        <Button variant="secondary" disabled={clock.busy || !clock.state?.onMeal} onClick={() => void clock.punch("meal_end")}>
          End meal
        </Button>
        <Button variant="secondary" disabled={clock.busy || !clock.state?.clockedIn || clock.state.onBreak} onClick={() => void clock.punch("break_start")}>
          Start break
        </Button>
        <Button variant="secondary" disabled={clock.busy || !clock.state?.onBreak} onClick={() => void clock.punch("break_end")}>
          End break
        </Button>
        <Button
          variant="clockOut"
          className={large ? "min-h-14 text-base" : ""}
          disabled={clock.busy || !clock.state?.clockedIn}
          onClick={() => void clock.punch("clock_out")}
        >
          Clock out
        </Button>
      </div>
      <ClockInTimesheetReview
        open={reviewOpen}
        busy={clock.busy}
        onClose={() => setReviewOpen(false)}
        onSubmit={async (decision, denialReason) => {
          const ok = await clock.punch("clock_in", { timesheetDecision: decision, denialReason });
          if (ok) setReviewOpen(false);
        }}
      />
    </section>
  );
}
