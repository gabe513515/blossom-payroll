"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

type RequestRow = {
  id: number;
  employeeId: number;
  employeeName: string;
  startsOn: string;
  endsOn: string;
  status: "pending" | "approved" | "declined";
  note: string;
};

export default function PtoPage() {
  const access = useAccess();
  const approver = access.role === "admin" || access.role === "specialist" || access.role === "manager";
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [startsOn, setStartsOn] = useState("2026-12-24");
  const [endsOn, setEndsOn] = useState("2026-12-24");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await api<{ requests: RequestRow[] }>("/api/pto");
      setRequests(result.requests);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load PTO.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function submit() {
    setSaving(true);
    try {
      const result = await api<{ requests: RequestRow[] }>("/api/pto", {
        method: "POST",
        body: JSON.stringify({ startsOn, endsOn, note }),
      });
      setRequests(result.requests);
      setNote("");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request PTO.");
    } finally {
      setSaving(false);
    }
  }

  async function decide(id: number, status: "approved" | "declined") {
    try {
      const result = await api<{ requests: RequestRow[] }>("/api/pto", {
        method: "PATCH",
        body: JSON.stringify({ id, status }),
      });
      setRequests(result.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update that request.");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Time off"
        title={approver ? "PTO requests" : "My PTO"}
        description={
          approver
            ? "Approve or decline time off. Pay rates and bank details stay with the company admin."
            : "Request paid time off. A manager or the company admin approves it."
        }
      />
      <ErrorBanner message={error} />
      {access.employeeId ? (
        <form
          className="mb-4 grid gap-3 rounded-3xl border border-line bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts">
              <input className={inputClass} type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
            </Field>
            <Field label="Ends">
              <input className={inputClass} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
            </Field>
          </div>
          <Field label="Note">
            <input className={inputClass} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <Button type="submit" disabled={saving}>
            Request PTO
          </Button>
        </form>
      ) : null}
      <div className="grid gap-2">
        {requests.map((request) => (
          <article key={request.id} className="rounded-3xl border border-line bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{request.employeeName}</p>
                <p className="text-sm text-muted">
                  {request.startsOn} to {request.endsOn}
                </p>
                {request.note ? <p className="mt-2 text-sm">{request.note}</p> : null}
              </div>
              <Badge tone={request.status === "approved" ? "good" : request.status === "declined" ? "bad" : "warn"}>
                {request.status}
              </Badge>
            </div>
            {approver && request.status === "pending" ? (
              <div className="mt-3 flex gap-2">
                <Button onClick={() => void decide(request.id, "approved")}>Approve</Button>
                <Button variant="secondary" onClick={() => void decide(request.id, "declined")}>
                  Decline
                </Button>
              </div>
            ) : null}
          </article>
        ))}
        {requests.length === 0 ? <p className="text-sm text-muted">No PTO requests yet.</p> : null}
      </div>
    </div>
  );
}
