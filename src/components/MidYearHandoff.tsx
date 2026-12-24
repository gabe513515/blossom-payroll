"use client";

import { useMemo, useState } from "react";
import { buildHandoffRequest, MID_YEAR_HANDOFF_CHECKLIST } from "@/lib/switch-handoff";

const fieldClass =
  "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base text-ink outline-none focus:border-pine";

export function MidYearHandoff() {
  const [companyName, setCompanyName] = useState("");
  const [firstPayday, setFirstPayday] = useState("");
  const [lastPriorPayday, setLastPriorPayday] = useState("");
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");

  const request = useMemo(
    () => buildHandoffRequest({ companyName, firstPayday, lastPriorPayday }),
    [companyName, firstPayday, lastPriorPayday],
  );
  const fullText = "Subject: " + request.subject + "\n\n" + request.body;

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 3000);
  }

  const mailto =
    "mailto:?subject=" + encodeURIComponent(request.subject) + "&body=" + encodeURIComponent(request.body);

  return (
    <section id="mid-year-handoff" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby="mid-year-handoff-title">
      <h2 id="mid-year-handoff-title" className="font-display text-3xl text-pine-deep">
        Mid-year switch and year-to-date handoff
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        Switching partway through the year is normal. The main thing is getting the year-to-date numbers and the quarterly
        filing dates right, and these four steps cover it.
      </p>

      <ol className="mt-5 grid gap-3 md:grid-cols-2">
        {MID_YEAR_HANDOFF_CHECKLIST.map((item, index) => (
          <li key={item.title} className="flex gap-3 rounded-2xl border border-line bg-white p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-sm font-semibold text-pine-deep">
              {index + 1}
            </span>
            <div>
              <p className="text-sm font-semibold text-pine-deep">{item.title}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{item.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid min-w-0 gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-start [&>*]:min-w-0">
        <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
          <h3 className="font-display text-2xl text-pine-deep">Ask your bookkeeper for the year-to-date numbers</h3>
          <p className="mt-2 text-sm leading-6 text-muted">
            Fill in your company name and first payday. We&apos;ll write the request for you to copy or open in your email.
          </p>
          <div className="mt-4 grid gap-4">
            <label className="text-sm" htmlFor="handoff-company">
              Company name
              <input id="handoff-company" className={fieldClass} value={companyName} onChange={(e) => setCompanyName(e.target.value)} maxLength={160} autoComplete="organization" />
            </label>
            <label className="text-sm" htmlFor="handoff-first">
              First payday on Blossom Payroll
              <input id="handoff-first" type="date" className={fieldClass} value={firstPayday} onChange={(e) => setFirstPayday(e.target.value)} />
            </label>
            <label className="text-sm" htmlFor="handoff-last">
              Last payday with your current provider <span className="text-muted">(optional)</span>
              <input id="handoff-last" type="date" className={fieldClass} value={lastPriorPayday} onChange={(e) => setLastPriorPayday(e.target.value)} />
            </label>
          </div>
          {request.quarterNote ? (
            <p className="mt-4 rounded-2xl bg-paper p-3 text-sm leading-6 text-pine-deep" data-testid="handoff-quarter-note">
              {request.quarterNote}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 rounded-3xl border border-line bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-2xl text-pine-deep">Your request, ready to send</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copy} className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                {copied === "copied" ? "Copied" : "Copy message"}
              </button>
              <a href={mailto} className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm font-medium text-pine-deep">
                Open in email
              </a>
            </div>
          </div>
          <p className="mt-2 text-sm text-muted" role="status">
            {copied === "failed" ? "Copy didn't work in this browser. Select the text below and copy it instead." : copied === "copied" ? "Copied to your clipboard." : ""}
          </p>
          <p className="mt-3 break-words text-sm font-semibold text-pine-deep">Subject: {request.subject}</p>
          <pre className="mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-paper p-4 font-sans text-sm leading-6 text-ink" data-testid="handoff-body">
            {request.body}
          </pre>
        </div>
      </div>
    </section>
  );
}

export function MigrationRequestForm() {
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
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
          contactPreference: phone.trim() ? "Phone: " + phone.trim() : "",
          note: "Done-with-you migration request from /switch.",
          website,
          sourcePage: "https://blossompayroll.com/switch",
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

  return (
    <section id="migration-help" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby="migration-help-title">
      <div className="grid min-w-0 gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-start [&>*]:min-w-0">
        <div>
          <h2 id="migration-help-title" className="font-display text-3xl text-pine-deep">
            Free done-with-you migration
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Want us to walk through the move with you? Leave your details and Gabriel or Timothy will call to plan your
            switch, including year-to-date totals if you are moving mid-year.
          </p>
          <p className="mt-3 text-sm text-muted">
            Or call us directly at{" "}
            <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">
              432-994-5563
            </a>
            .
          </p>
        </div>

        {sent ? (
          <div className="rounded-3xl border border-line bg-white p-6" role="status">
            <h3 className="font-display text-2xl text-pine-deep">Thanks, we got your request.</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              Gabriel or Timothy will reach out soon to plan your switch. If you&apos;d rather talk now, call 432-994-5563.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3 rounded-3xl border border-line bg-white p-5 sm:grid-cols-2 sm:p-6">
            <label className="text-sm" htmlFor="migration-name">
              Your name
              <input id="migration-name" className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" />
            </label>
            <label className="text-sm" htmlFor="migration-business">
              Business name
              <input id="migration-business" className={fieldClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={160} autoComplete="organization" />
            </label>
            <label className="text-sm" htmlFor="migration-team">
              Number of employees
              <input id="migration-team" className={fieldClass} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} maxLength={40} inputMode="numeric" />
            </label>
            <label className="text-sm" htmlFor="migration-phone">
              Phone <span className="text-muted">(optional)</span>
              <input id="migration-phone" type="tel" className={fieldClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} autoComplete="tel" />
            </label>
            <label className="text-sm sm:col-span-2" htmlFor="migration-email">
              Email
              <input id="migration-email" type="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={120} autoComplete="email" />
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
                {sending ? "Sending…" : "Request a migration call"}
              </button>
              <a href="tel:4329945563" className="inline-flex min-h-12 items-center rounded-full border border-line px-5 text-sm font-medium text-pine-deep">
                Call 432-994-5563
              </a>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
