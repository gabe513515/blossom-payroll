"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";

type CompanyRow = {
  email: string;
  name: string;
  role: string;
  termsVersion: string;
  termsAcceptedAt: string | null;
  privacyVersion: string;
  privacyAcceptedAt: string | null;
  current: boolean;
};

type QueueRow = { id: number; employee_name: string; hire_date: string; due_date: string; status: string; state: string };

export default function CompliancePage() {
  const access = useAccess();
  const allowed = canRunPayroll(access);
  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!allowed) return;
    api<{ company: CompanyRow[] }>("/api/legal-acceptance?company=1")
      .then((result) => setRows(result.company ?? []))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the legal acceptance audit."));
    api<{ queue: QueueRow[] }>("/api/new-hire")
      .then((result) => setQueue(result.queue))
      .catch(() => setQueue([]));
  }, [allowed]);

  if (!allowed) {
    return (
      <div className="grid gap-4">
        <PageHeader eyebrow="Compliance" title="Legal acceptance" description="Company admins and payroll specialists review Terms and Privacy acceptance." />
        <p className="text-sm text-muted">This overview is limited to company admins and payroll specialists.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Compliance"
        title="Compliance"
        description="Legal acceptance, state new-hire reporting, workers' compensation payroll, and required customer agreements."
      />
      <ErrorBanner message={error} />
      {notice ? <p className="text-sm text-pine-deep">{notice}</p> : null}
      <p className="text-sm text-muted">
        Review the current <Link href="/terms" className="text-pine">Terms of Service</Link> and{" "}
        <Link href="/privacy" className="text-pine">Privacy Policy</Link>. Legal text should be reviewed by counsel before a live commercial launch.
      </p>
      <section className="overflow-x-auto rounded-3xl border border-line bg-card">
        <table className="min-w-[720px] w-full text-left text-sm">
          <thead className="bg-paper text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-3">Person</th>
              <th className="px-3 py-3">Terms</th>
              <th className="px-3 py-3">Privacy</th>
              <th className="px-3 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.email} className="border-t border-line">
                <td className="px-3 py-3">
                  <p className="font-medium text-pine-deep">{row.name}</p>
                  <p className="text-xs text-muted">{row.email}</p>
                </td>
                <td className="px-3 py-3">{row.termsAcceptedAt ? `${row.termsVersion} · ${row.termsAcceptedAt}` : "Not recorded"}</td>
                <td className="px-3 py-3">{row.privacyAcceptedAt ? `${row.privacyVersion} · ${row.privacyAcceptedAt}` : "Not recorded"}</td>
                <td className="px-3 py-3">
                  <Badge tone={row.current ? "good" : "warn"}>{row.current ? "Current" : "Needs acceptance"}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="p-4 text-sm text-muted">No employee emails are on file yet.</p> : null}
      </section>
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
