"use client";

import { useEffect, useState } from "react";
import { Button, Field, Modal, inputClass } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatDayLabel, formatRange, formatTime } from "@/lib/dates";
import { punchTypeLabel } from "@/lib/clock-format";

type ReviewPayload = {
  payPeriod: { start: string; end: string };
  hours: number;
  timesheets: Array<{
    id: number;
    workDate: string;
    clockIn: string;
    clockOut: string;
    breakMinutes: number;
    paidHours: number;
  }>;
  punches: Array<{ date: string; type: string; at: string }>;
};

export function ClockInTimesheetReview({
  open,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (decision: "approved" | "denied", denialReason: string) => Promise<void>;
}) {
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [mode, setMode] = useState<"choose" | "deny">("choose");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setMode("choose");
    setReason("");
    setError("");
    api<ReviewPayload>("/api/punches/timesheet-review")
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load this pay period."));
  }, [open]);

  if (!open) return null;

  return (
    <Modal title="Timesheet Approval" onClose={onClose}>
      <p className="text-sm leading-6 text-muted">
        Review your recorded hours and recent punches for this pay period before clocking in.
      </p>
      {data ? (
        <>
          <p className="mt-3 text-sm font-medium text-pine-deep">
            {formatRange(data.payPeriod.start, data.payPeriod.end)} · {hoursLabel(data.hours)} recorded
          </p>
          <ul className="mt-3 grid max-h-36 gap-2 overflow-y-auto text-sm">
            {data.timesheets.length === 0 ? <li className="text-muted">No timesheet hours are recorded yet this period.</li> : null}
            {data.timesheets.map((row) => (
              <li key={row.id} className="rounded-2xl bg-paper px-3 py-2">
                {formatDayLabel(row.workDate)} · {formatTime(row.clockIn)}
                {row.clockOut ? ` – ${formatTime(row.clockOut)}` : " – open"} · {hoursLabel(row.paidHours)}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-copper">Recent punches</p>
          <ul className="mt-2 grid max-h-28 gap-1 overflow-y-auto text-sm">
            {data.punches.length === 0 ? <li className="text-muted">No punches recorded yet this period.</li> : null}
            {data.punches.map((punch) => (
              <li key={`${punch.type}-${punch.at}`}>
                {formatDayLabel(punch.date)} · {punchTypeLabel(punch.type)} · {punch.at}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">Loading this pay period…</p>
      )}
      {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={busy || !data} onClick={() => void onSubmit("approved", "")}>
          Approve Timesheet
        </Button>
        <Button variant="secondary" disabled={busy || !data} onClick={() => setMode("deny")}>
          Deny Timesheet
        </Button>
      </div>
      {mode === "deny" ? (
        <div className="mt-4 grid gap-3">
          <Field label="Reason for Denial">
            <textarea
              className={`${inputClass} min-h-24 py-2`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
            />
          </Field>
          <Button
            disabled={busy || reason.trim() === ""}
            onClick={() => {
              if (!reason.trim()) {
                setError("Enter a Reason for Denial before submitting.");
                return;
              }
              void onSubmit("denied", reason.trim());
            }}
          >
            Submit denial and clock in
          </Button>
        </div>
      ) : null}
    </Modal>
  );
}
