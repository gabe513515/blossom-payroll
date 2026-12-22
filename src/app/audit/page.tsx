"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ManagerOnly } from "@/components/AccessProvider";
import { ErrorBanner, PageHeader } from "@/components/ui";

type Entry = {
  id: number;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  created_at: string;
};

export default function AuditPage() {
  return (
    <ManagerOnly>
      <AuditDesk />
    </ManagerOnly>
  );
}

function AuditDesk() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ entries: Entry[] }>("/api/audit")
      .then((result) => setEntries(result.entries))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the audit log."));
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Audit"
        title="Change history"
        description="Timesheet corrections, pay rates, bank details, roles, documents, and payroll runs are recorded with the actor and timestamp."
      />
      <ErrorBanner message={error} />
      <div className="grid gap-2">
        {entries.map((entry) => (
          <article key={entry.id} className="rounded-2xl border border-line bg-card p-3 text-sm">
            <p className="font-medium">
              {entry.action} · {entry.entity_type} {entry.entity_id}
            </p>
            <p className="text-xs text-muted">
              {entry.actor_email || "Unknown actor"} · {entry.created_at}
            </p>
          </article>
        ))}
        {entries.length === 0 ? <p className="text-sm text-muted">No audit entries yet.</p> : null}
      </div>
    </div>
  );
}
