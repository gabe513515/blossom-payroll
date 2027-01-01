"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, FileSignature, Printer, Send } from "lucide-react";
import { api } from "@/lib/api";
import type { HrDocumentAcknowledgement, HrDocType } from "@/lib/hr-documents";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal } from "@/components/ui";

type SimpleEmployee = { id: number; name?: string; firstName?: string; lastName?: string; email: string };

export function HrDocumentsPanel({ mode }: { mode: "employee" | "manager" }) {
  const [documents, setDocuments] = useState<HrDocumentAcknowledgement[]>([]);
  const [employees, setEmployees] = useState<SimpleEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showSend, setShowSend] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [docType, setDocType] = useState<HrDocType>("handbook");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const [activeDoc, setActiveDoc] = useState<HrDocumentAcknowledgement | null>(null);
  const [typedSignature, setTypedSignature] = useState("");
  const [signing, setSigning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = mode === "employee" ? "?mine=1" : "";
      const res = await api<{ documents: HrDocumentAcknowledgement[] }>(`/api/hr-documents${qs}`);
      setDocuments(res.documents ?? []);
      if (mode === "manager") {
        const empRes = await api<{ employees: SimpleEmployee[] }>("/api/employees").catch(() => ({ employees: [] }));
        setEmployees(empRes.employees ?? []);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load HR documents.");
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError("");
    setNotice("");
    try {
      await api("/api/hr-documents", {
        method: "POST",
        body: JSON.stringify({
          employeeId: Number(employeeId),
          docType,
          title,
          body,
        }),
      });
      setShowSend(false);
      setTitle("");
      setBody("");
      setNotice("Document sent to the employee's My HR inbox for e-signature.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send document.");
    } finally {
      setSending(false);
    }
  }

  async function handleSign(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDoc) return;
    setSigning(true);
    setError("");
    try {
      const res = await api<{ document: HrDocumentAcknowledgement }>(
        `/api/hr-documents/${activeDoc.id}/sign`,
        {
          method: "POST",
          body: JSON.stringify({ signedName: typedSignature }),
        },
      );
      setActiveDoc(res.document);
      setTypedSignature("");
      setNotice("Document signed and recorded in the audit log.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign document.");
    } finally {
      setSigning(false);
    }
  }

  return (
    <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">
            Offer Letters &amp; Handbook E-Signatures
          </p>
          <h2 className="mt-1 font-display text-xl text-pine-deep sm:text-2xl">
            {mode === "manager" ? "Sent Documents & Acknowledgements" : "Documents to Review & Sign"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {mode === "manager"
              ? "Send offer letters and handbook acknowledgements to staff. Every e-signature logs timestamp, IP, and user-agent."
              : "Review pending offer letters and handbook acknowledgements, sign with your typed name, and print signed records anytime."}
          </p>
        </div>
        {mode === "manager" && (
          <Button type="button" onClick={() => setShowSend(true)} className="shrink-0">
            <Send className="mr-2 h-4 w-4" />
            Send Document
          </Button>
        )}
      </div>

      {error && <div className="mt-4"><ErrorBanner message={error} /></div>}
      {notice && (
        <div className="mt-4 rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-sm text-[#1e40af]">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="mt-4 text-sm text-muted">Loading documents…</p>
      ) : documents.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-[#f8fbff] p-5 text-sm text-muted">
          {mode === "manager"
            ? "No offer letters or handbook acknowledgements have been sent yet."
            : "No offer letters or handbook acknowledgements are assigned to you right now."}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-[#fbfdff] p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#e7f1ff] px-2.5 py-0.5 text-xs font-medium text-[#1e40af]">
                    {doc.docType === "offer_letter" ? "Offer Letter" : "Handbook"}
                  </span>
                  <Badge tone={doc.status === "signed" ? "pine" : "warn"}>
                    {doc.status === "signed" ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Signed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> Pending
                      </span>
                    )}
                  </Badge>
                </div>
                <p className="mt-1.5 font-medium text-pine-deep">{doc.title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {mode === "manager" ? `${doc.employeeName} (${doc.employeeEmail}) · ` : ""}
                  Sent {doc.sentAt.slice(0, 10)}
                  {doc.status === "signed" && doc.signedAt
                    ? ` · Signed by ${doc.signedName} on ${doc.signedAt.slice(0, 10)}`
                    : ""}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  type="button"
                  variant={doc.status === "pending" && mode === "employee" ? "primary" : "secondary"}
                  onClick={() => {
                    setActiveDoc(doc);
                    setTypedSignature("");
                  }}
                >
                  <FileSignature className="mr-1.5 h-4 w-4" />
                  {doc.status === "pending" && mode === "employee" ? "Review & Sign" : "View / Print"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showSend && mode === "manager" && (
        <Modal title="Send Offer Letter or Handbook Acknowledgement" onClose={() => setShowSend(false)}>
          <form onSubmit={handleSend} className="space-y-4">
            <Field label="Employee">
              <select
                className={inputClass}
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">Select an employee…</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name || `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim() || emp.email} ({emp.email})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Document Type">
              <select
                className={inputClass}
                value={docType}
                onChange={(e) => setDocType(e.target.value as HrDocType)}
              >
                <option value="handbook">Handbook Acknowledgement</option>
                <option value="offer_letter">Offer Letter</option>
              </select>
            </Field>
            <Field label="Title">
              <input
                className={inputClass}
                required
                placeholder="e.g. 2027 Employee Handbook Acknowledgement"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Document Text">
              <textarea
                className={`${inputClass} min-h-36`}
                required
                placeholder="Paste the offer letter terms or handbook acknowledgement text here…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowSend(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={sending}>
                {sending ? "Sending…" : "Send for E-Signature"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {activeDoc && (
        <Modal title={activeDoc.title} onClose={() => setActiveDoc(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                {activeDoc.docType === "offer_letter" ? "Offer Letter" : "Handbook Acknowledgement"} ·{" "}
                {activeDoc.employeeName}
              </span>
              <Badge tone={activeDoc.status === "signed" ? "pine" : "warn"}>
                {activeDoc.status === "signed" ? "Signed" : "Pending"}
              </Badge>
            </div>

            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-line bg-[#f8fbff] p-4 text-sm text-pine-deep">
              {activeDoc.body}
            </div>

            {activeDoc.status === "signed" ? (
              <div className="rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-4 text-xs text-pine-deep">
                <p className="font-semibold text-[#1e40af]">Electronic Signature Record</p>
                <p className="mt-1">Signed Name: <strong>{activeDoc.signedName}</strong></p>
                <p className="mt-0.5">Signed At (UTC): {activeDoc.signedAt}</p>
                <p className="mt-0.5">IP Address: {activeDoc.signerIp}</p>
                <p className="mt-0.5 break-all">User Agent: {activeDoc.signerUserAgent}</p>
                <p className="mt-0.5 break-all">SHA-256 Record Hash: {activeDoc.signatureHash}</p>
                <div className="mt-3">
                  <Button type="button" variant="secondary" onClick={() => window.print()}>
                    <Printer className="mr-1.5 h-4 w-4" />
                    Print Signed Record
                  </Button>
                </div>
              </div>
            ) : mode === "employee" ? (
              <form onSubmit={handleSign} className="space-y-3 rounded-2xl border border-line bg-white p-4">
                <Field label="Type your full legal name to electronically sign">
                  <input
                    className={inputClass}
                    required
                    placeholder={activeDoc.employeeName}
                    value={typedSignature}
                    onChange={(e) => setTypedSignature(e.target.value)}
                  />
                </Field>
                <p className="text-xs text-muted">
                  By typing your name and clicking Sign Document, you acknowledge and agree to this document. Your
                  signature, timestamp, IP address, and browser user-agent will be recorded in the audit log.
                </p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setActiveDoc(null)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={signing || !typedSignature.trim()}>
                    {signing ? "Signing…" : "Sign Document"}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-muted">Waiting for {activeDoc.employeeName} to sign in My HR.</p>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
