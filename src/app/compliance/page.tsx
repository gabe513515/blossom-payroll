"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ManagerOnly } from "@/components/AccessProvider";
import { Button, ErrorBanner, PageHeader } from "@/components/ui";

type QueueRow = { id: number; employee_name: string; hire_date: string; due_date: string; status: string; state: string };

export default function CompliancePage() {
  return (
    <ManagerOnly>
      <ComplianceDesk />
    </ManagerOnly>
  );
}

function ComplianceDesk() {
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void api<{ queue: QueueRow[] }>("/api/new-hire")
      .then((result) => setQueue(result.queue))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the new-hire queue."));
  }, []);

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Payroll" title="Compliance" description="State new-hire reporting, workers' compensation payroll, and required customer agreements." />
      {error ? <ErrorBanner message={error} /> : null}
      {notice ? <p className="text-sm text-pine-deep">{notice}</p> : null}
      <section className="rounded-3xl border border-line bg-white p-5">
        <h2 className="font-display text-2xl text-pine-deep">New-hire reporting</h2>
        <p className="mt-2 text-sm text-muted">Reports are due within 20 days of the hire date. Download the state-standard file for your agency portal.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm text-white" href="/api/new-hire?export=1">
            Download new-hire report
          </a>
          <a className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm" href="/api/new-hire?export=workers-comp">
            Workers&apos; comp payroll export
          </a>
        </div>
        <ul className="mt-4 grid gap-2 text-sm">
          {queue.map((row) => (
            <li key={row.id} className="rounded-2xl border border-line px-4 py-3">
              {row.employee_name} · hired {row.hire_date} · due {row.due_date} · {row.state} · {row.status}
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-3xl border border-line bg-white p-5">
        <h2 className="font-display text-2xl text-pine-deep">Customer agreements</h2>
        <p className="mt-2 text-sm text-muted">Counsel-review notice: have your attorney review these templates before relying on them.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ["dpa", "Accept DPA"],
            ["ach", "Accept ACH authorization"],
            ["wisp", "Accept safeguards disclosure"],
          ].map(([key, label]) => (
            <Button
              key={key}
              variant="secondary"
              onClick={() => {
                void api("/api/legal/accept", { method: "POST", body: JSON.stringify({ documentKey: key }) })
                  .then(() => setNotice(`${label} recorded.`))
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not record acceptance."));
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
