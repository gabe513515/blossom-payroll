"use client";

import { useState } from "react";
import { Badge, Button, inputClass } from "@/components/ui";
import {
  actionStatusLabel,
  disciplinaryLevelLabel,
  offenseTierLabel,
  type CorrectiveActionStatus,
  type OffenseTier,
  type ResultingLevel,
} from "@/lib/corrective-discipline";
import { formatDayLabel } from "@/lib/dates";

export type CorrectiveActionView = {
  id: number;
  employeeId: number;
  employeeName: string;
  offenseTier: OffenseTier;
  offenseCode?: string;
  resultingLevel: ResultingLevel;
  incidentDate: string;
  expiresOn: string;
  reason: string;
  notes: string;
  issuedByName: string;
  acknowledgedAt: string | null;
  employeeStatement?: string;
  declinedAt?: string | null;
  declinedByName?: string;
  declinedWitnessNote?: string;
  status: CorrectiveActionStatus;
};

function statusTone(status: CorrectiveActionStatus): "neutral" | "good" | "warn" | "bad" | "pine" {
  if (status === "active") return "warn";
  if (status === "acknowledged") return "pine";
  if (status === "declined") return "warn";
  if (status === "terminated") return "bad";
  return "neutral";
}

function EmptyArt() {
  return (
    <svg viewBox="0 0 168 120" className="mx-auto h-24 w-36" aria-hidden="true">
      <rect x="36" y="30" width="96" height="70" rx="16" fill="#e7f1ff" />
      <rect x="54" y="18" width="60" height="22" rx="11" fill="#0b3a6e" />
      <path d="M58 62h52M58 78h34" stroke="#0b3a6e" strokeWidth="5" strokeLinecap="round" />
      <circle cx="118" cy="86" r="14" fill="#1f8a5b" />
      <path d="M112 86.5 116.2 91 125 81.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CorrectiveActionList({
  actions,
  emptyTitle = "No active corrective actions",
  emptyBody = "Your record is clear. If a write-up is issued, it will appear here with the offense, severity, dates, and who issued it.",
  showEmployee = false,
  onAcknowledge,
  onDecline,
}: {
  actions: CorrectiveActionView[];
  emptyTitle?: string;
  emptyBody?: string;
  showEmployee?: boolean;
  onAcknowledge?: (id: number, statement: string) => void;
  onDecline?: (id: number, witnessNote: string) => void;
}) {
  const [statement, setStatement] = useState("");
  const [witnessNote, setWitnessNote] = useState("");
  const active = actions.filter(
    (action) => action.status === "active" || action.status === "acknowledged" || action.status === "declined",
  );

  if (actions.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-line bg-paper px-4 py-10 text-center">
        <EmptyArt />
        <p className="mt-4 font-display text-2xl text-pine-deep">{emptyTitle}</p>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">{emptyBody}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {active.length === 0 && !showEmployee ? (
        <div className="rounded-3xl border border-dashed border-line bg-paper px-4 py-8 text-center">
          <EmptyArt />
          <p className="mt-4 font-display text-2xl text-pine-deep">{emptyTitle}</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">{emptyBody}</p>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-3xl border border-line">
        <table className="min-w-[720px] w-full text-left text-sm">
          <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
            <tr>
              {showEmployee ? <th className="px-3 py-3 font-medium">Employee</th> : null}
              <th className="px-3 py-3 font-medium">Offense</th>
              <th className="px-3 py-3 font-medium">Tier</th>
              <th className="px-3 py-3 font-medium">Resulting level</th>
              <th className="px-3 py-3 font-medium">Incident date</th>
              <th className="px-3 py-3 font-medium">End date</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Issued by</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((action) => (
              <tr key={action.id} className="border-t border-line align-top">
                {showEmployee ? <td className="px-3 py-3 font-medium text-pine-deep">{action.employeeName}</td> : null}
                <td className="px-3 py-3">
                  <p className="font-medium text-ink">{action.reason}</p>
                  {action.notes ? <p className="mt-1 text-xs leading-5 text-muted">{action.notes}</p> : null}
                  {action.employeeStatement ? (
                    <p className="mt-1 text-xs leading-5 text-muted">Employee statement: {action.employeeStatement}</p>
                  ) : null}
                  {action.declinedAt ? (
                    <p className="mt-1 text-xs leading-5 text-muted">
                      Employee declined to sign · {action.declinedByName || "Manager"} · {action.declinedWitnessNote}
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-3">{offenseTierLabel(action.offenseTier)}</td>
                <td className="px-3 py-3">{disciplinaryLevelLabel(action.resultingLevel)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{formatDayLabel(action.incidentDate)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{formatDayLabel(action.expiresOn)}</td>
                <td className="px-3 py-3">
                  <Badge tone={statusTone(action.status)}>{actionStatusLabel(action.status)}</Badge>
                </td>
                <td className="px-3 py-3">{action.issuedByName || "Company admin"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {actions
        .filter((action) => action.status === "active" || (onDecline && action.status === "declined" && !action.acknowledgedAt))
        .map((action) => (
          <div key={`ack-${action.id}`} className="rounded-3xl border border-line bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Acknowledgement</p>
            <p className="mt-1 font-medium text-pine-deep">{action.reason}</p>
            {onAcknowledge && action.status === "active" ? (
              <div className="mt-3 grid gap-2">
                <input
                  className={inputClass}
                  value={statement}
                  onChange={(event) => setStatement(event.target.value)}
                  placeholder="Optional employee statement"
                />
                <Button variant="secondary" onClick={() => onAcknowledge(action.id, statement)}>
                  Acknowledge Receipt
                </Button>
              </div>
            ) : null}
            {onDecline && !action.acknowledgedAt ? (
              <div className="mt-3 grid gap-2">
                <input
                  className={inputClass}
                  value={witnessNote}
                  onChange={(event) => setWitnessNote(event.target.value)}
                  placeholder="Witness name or note"
                />
                <Button variant="secondary" onClick={() => onDecline(action.id, witnessNote)}>
                  Employee Declined to Sign
                </Button>
              </div>
            ) : null}
          </div>
        ))}
    </div>
  );
}
