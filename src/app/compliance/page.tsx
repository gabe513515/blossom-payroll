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
      <ComplianceLegalPackPanel />
    </div>
  );
}

type PackDoc = { key: string; title: string; summary: string; plainText?: string; printableHtml?: string };
type ExternalItem = { key: string; title: string; category: string; ready: boolean; detail: string };

function ComplianceLegalPackPanel() {
  const [legalName, setLegalName] = useState("");
  const [ein, setEin] = useState("");
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [stateOfFormation, setStateOfFormation] = useState("TX");
  const [supportEmail, setSupportEmail] = useState("support@blossompayroll.com");
  const [docs, setDocs] = useState<PackDoc[]>([]);
  const [checklist, setChecklist] = useState<ExternalItem[]>([]);
  const [previewDoc, setPreviewDoc] = useState<PackDoc | null>(null);
  const [packError, setPackError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{
      defaults: {
        legalName: string;
        ein: string;
        registeredAddress: string;
        stateOfFormation: string;
        supportEmail: string;
      };
      documents: PackDoc[];
      externalChecklist: ExternalItem[];
    }>("/api/compliance/pack")
      .then((res) => {
        setLegalName(res.defaults.legalName);
        setEin(res.defaults.ein);
        setRegisteredAddress(res.defaults.registeredAddress);
        setStateOfFormation(res.defaults.stateOfFormation);
        setSupportEmail(res.defaults.supportEmail);
        setDocs(res.documents);
        setChecklist(res.externalChecklist);
      })
      .catch(() => undefined);
  }, []);

  const payload = { legalName, ein, registeredAddress, stateOfFormation, supportEmail };

  const generateAll = async () => {
    setBusy(true);
    setPackError("");
    try {
      const res = await api<{ documents: PackDoc[]; externalChecklist: ExternalItem[] }>("/api/compliance/pack", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setDocs(res.documents);
      setChecklist(res.externalChecklist);
      setPreviewDoc(res.documents[0] ?? null);
    } catch (err: unknown) {
      setPackError(err instanceof Error ? err.message : "Could not generate compliance pack.");
    } finally {
      setBusy(false);
    }
  };

  const downloadDoc = async (docKey: string, format: "pdf" | "html") => {
    setBusy(true);
    setPackError("");
    try {
      const response = await fetch("/api/compliance/pack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, docKey, format }),
      });
      if (!response.ok) throw new Error("Could not download compliance document.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `blossom-${docKey}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setPackError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      <section className="grid gap-4 rounded-3xl border border-line bg-white p-5">
        <div>
          <h2 className="font-display text-2xl text-pine-deep">Compliance &amp; Legal Pack Generator</h2>
          <p className="mt-1 text-sm text-muted">
            Enter your LLC legal details once to populate, preview, and download printable HTML or PDF copies of all 6 launch legal documents.
          </p>
        </div>
        {packError ? <ErrorBanner message={packError} /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs font-medium text-ink">
            LLC Legal Name
            <input className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="Blossom Payroll LLC" />
          </label>
          <label className="grid gap-1 text-xs font-medium text-ink">
            Federal EIN
            <input className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" value={ein} onChange={(e) => setEin(e.target.value)} placeholder="12-3456789" />
          </label>
          <label className="grid gap-1 text-xs font-medium text-ink sm:col-span-2">
            Registered Business Address
            <input className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" value={registeredAddress} onChange={(e) => setRegisteredAddress(e.target.value)} placeholder="100 Main St, Suite 200, Midland, TX 79701" />
          </label>
          <label className="grid gap-1 text-xs font-medium text-ink">
            State of Formation
            <input className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" value={stateOfFormation} onChange={(e) => setStateOfFormation(e.target.value)} maxLength={2} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-ink">
            Support &amp; Compliance Email
            <input className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void generateAll()}>
            Generate &amp; Preview All 6 Documents
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {docs.map((doc) => (
            <div key={doc.key} className="flex flex-col justify-between gap-2 rounded-2xl border border-line bg-paper p-3">
              <div>
                <p className="font-medium text-pine-deep">{doc.title}</p>
                <p className="text-xs text-muted">{doc.summary}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {doc.plainText ? (
                  <Button variant="secondary" onClick={() => setPreviewDoc(doc)}>Preview</Button>
                ) : null}
                <Button variant="secondary" disabled={busy} onClick={() => void downloadDoc(doc.key, "pdf")}>PDF</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void downloadDoc(doc.key, "html")}>Printable HTML</Button>
              </div>
            </div>
          ))}
        </div>
        {previewDoc?.plainText ? (
          <div className="rounded-2xl border border-line bg-paper p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-pine-deep">Preview: {previewDoc.title}</h3>
              <Button variant="secondary" onClick={() => setPreviewDoc(null)}>Close</Button>
            </div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs text-ink">{previewDoc.plainText}</pre>
          </div>
        ) : null}
      </section>

      <section className="grid gap-3 rounded-3xl border border-line bg-white p-5">
        <h2 className="font-display text-2xl text-pine-deep">Go-Live External Readiness Checklist</h2>
        <p className="text-sm text-muted">
          Track the real-world business gates required alongside your 100% software stack before processing live paid ACH clients.
        </p>
        <div className="grid gap-2">
          {checklist.map((item) => (
            <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-paper px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-pine-deep">{item.title}</p>
                <p className="text-xs text-muted">{item.detail}</p>
              </div>
              <Badge tone={item.ready ? "good" : "warn"}>{item.ready ? "Ready" : "Action Needed"}</Badge>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

