"use client";

import { useState } from "react";

const fieldClass =
  "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base text-ink outline-none focus:border-pine";

export function LeadForm({ source, idPrefix = "lead" }: { source?: string; idPrefix?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [contactPreference, setContactPreference] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          businessName,
          teamSize,
          contactPreference,
          note,
          website,
          sourcePage: source ?? (typeof window !== "undefined" ? window.location.href : ""),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "We couldn't send your request. Please call 432-994-5563.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send your request. Please call 432-994-5563.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-3xl border border-line bg-white p-6" role="status">
        <h3 className="font-display text-2xl text-pine-deep">Thanks, we got your request.</h3>
        <p className="mt-2 text-sm leading-6 text-muted">
          Gabriel or Timothy will reach out soon. If you&apos;d rather talk now, call 432-994-5563 directly.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-3xl border border-line bg-white p-5 sm:grid-cols-2 sm:p-6">
      <label className="text-sm" htmlFor={idPrefix + "-name"}>
        Your name
        <input id={idPrefix + "-name"} className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" />
      </label>
      <label className="text-sm" htmlFor={idPrefix + "-email"}>
        Work email
        <input id={idPrefix + "-email"} type="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={120} autoComplete="email" />
      </label>
      <label className="text-sm" htmlFor={idPrefix + "-business"}>
        Business name <span className="text-muted">(optional)</span>
        <input id={idPrefix + "-business"} className={fieldClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={160} autoComplete="organization" />
      </label>
      <label className="text-sm" htmlFor={idPrefix + "-team"}>
        Team size <span className="text-muted">(optional)</span>
        <input id={idPrefix + "-team"} className={fieldClass} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} maxLength={40} inputMode="numeric" />
      </label>
      <label className="text-sm sm:col-span-2" htmlFor={idPrefix + "-contact"}>
        Phone or best time to reach you <span className="text-muted">(optional)</span>
        <input id={idPrefix + "-contact"} className={fieldClass} value={contactPreference} onChange={(e) => setContactPreference(e.target.value)} maxLength={160} autoComplete="tel" />
      </label>
      <label className="text-sm sm:col-span-2" htmlFor={idPrefix + "-note"}>
        Anything you&apos;d like us to know? <span className="text-muted">(optional)</span>
        <textarea id={idPrefix + "-note"} className={fieldClass + " min-h-24 py-2"} value={note} onChange={(e) => setNote(e.target.value)} maxLength={3000} rows={3} />
      </label>
      <div aria-hidden="true" className="hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>
      {error ? (
        <p className="text-sm text-red-700 sm:col-span-2" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={sending} className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white disabled:opacity-60">
          {sending ? "Sending…" : "Ask for a walkthrough"}
        </button>
        <a href="tel:4329945563" className="inline-flex min-h-12 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
          Call 432-994-5563
        </a>
      </div>
    </form>
  );
}
