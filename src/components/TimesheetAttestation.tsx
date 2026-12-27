"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Field, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { formatRange } from "@/lib/dates";

type AttestationPayload = {
  period: { start: string; end: string };
  statement: string;
  attestation: { status: string; note: string; attestedAt: string } | null;
};

export function TimesheetAttestation() {
  const [data, setData] = useState<AttestationPayload | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    const result = await api<AttestationPayload>("/api/timesheet-attestation");
    setData(result);
    setNote(result.attestation?.note ?? "");
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the timesheet attestation."));
  }, []);

  async function submit(discrepancy: boolean) {
    setSaving(true);
    try {
      const result = await api<AttestationPayload>("/api/timesheet-attestation", {
        method: "POST",
        body: JSON.stringify({ discrepancy, note }),
      });
      setData(result);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the attestation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pay-period timesheet</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Timesheet Attestation</h2>
        </div>
        {data?.attestation ? (
          <Badge tone={data.attestation.status === "Attested" ? "good" : "warn"}>{data.attestation.status}</Badge>
        ) : (
          <Badge tone="neutral">Not attested</Badge>
        )}
      </div>
      <p className="mt-2 text-sm text-muted">
        {data ? formatRange(data.period.start, data.period.end) : "Loading this pay period…"}
      </p>
      <p className="mt-3 text-sm leading-6 text-ink">{data?.statement}</p>
      <div className="mt-3">
        <Field label="Discrepancy note (optional unless you report a discrepancy)">
          <textarea className={`${inputClass} min-h-20 py-2`} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </div>
      {error ? <p className="mt-2 text-sm text-alert">{error}</p> : null}
      {data?.attestation ? (
        <p className="mt-2 text-xs text-muted">Recorded {data.attestation.attestedAt} UTC</p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={saving} onClick={() => void submit(false)}>
          Attest hours
        </Button>
        <Button variant="secondary" disabled={saving} onClick={() => void submit(true)}>
          Report discrepancy
        </Button>
      </div>
    </section>
  );
}
