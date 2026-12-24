"use client";

import { useCallback, useEffect, useState } from "react";
import { ClockPanel } from "@/components/ClockPanel";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/ui";
import { useAccess } from "@/components/AccessProvider";

export default function ClockPage() {
  const access = useAccess();
  const linkedToEmployee = access.employeeId != null;
  const [punches, setPunches] = useState<Array<{ type: string; at: string }>>([]);

  const loadPunches = useCallback(() => {
    // Owners/admins not linked to an employee record cannot have punches; skip the request that would return 400.
    if (!linkedToEmployee) {
      setPunches([]);
      return;
    }
    api<{ punches?: Array<{ type: string; at: string }> }>("/api/punches")
      .then((result) => setPunches(result.punches ?? []))
      .catch(() => setPunches([]));
  }, [linkedToEmployee]);

  useEffect(() => {
    loadPunches();
  }, [loadPunches]);

  return (
    <div>
      <PageHeader eyebrow="Time clock" title="Clock" description="Clock in, take meals and breaks, and review today's punches." />
      <ClockPanel large onPunch={loadPunches} />
      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">Today&apos;s punches</h2>
        {punches.length === 0 ? <p className="text-sm text-muted">No punches yet today.</p> : null}
        <ul className="grid gap-2 text-sm">
          {punches.map((punch) => (
            <li key={`${punch.type}-${punch.at}`} className="rounded-2xl bg-paper px-3 py-2">
              {punch.type.replaceAll("_", " ")} · {punch.at}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
