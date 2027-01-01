"use client";

import { useEffect, useState } from "react";
import { api, money } from "@/lib/api";
import type { PayrollCompletionGuide as Guide } from "@/lib/payroll-completion-guide";

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function PayrollCompletionGuide({
  runId,
  onDownloadAch,
  onOpenBankSetup,
  achBusy,
}: {
  runId: number;
  onDownloadAch: () => void;
  onOpenBankSetup: () => void;
  achBusy?: boolean;
}) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setGuide(null);
    api<{ guide: Guide }>("/api/payroll/runs/" + runId + "/completion-guide")
      .then((result) => {
        if (!cancelled) setGuide(result.guide);
      })
      .catch(() => {
        if (!cancelled) setGuide(null);
      });
    return () => {
      cancelled = true;
    };
  }, [runId]);

  if (!guide) return null;

  return (
    <section className="mb-4 rounded-3xl border border-blue-100 bg-white p-4 shadow-sm" aria-labelledby="payroll-completion-guide-title">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Self-service payroll</p>
          <h2 id="payroll-completion-guide-title" className="mt-1 font-display text-xl text-pine-deep">
            How to Complete This Payroll (3 Steps)
          </h2>
        </div>
        <button
          type="button"
          aria-expanded={open}
          className="inline-flex min-h-10 shrink-0 items-center justify-center self-start rounded-full border border-line px-4 text-xs font-medium text-pine-deep hover:bg-paper"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Collapse" : "Show steps"}
        </button>
      </div>

      {open ? (
        <ol className="mt-4 grid gap-3">
          {guide.steps.map((step) => (
            <li key={step.number} className="flex flex-col gap-3 rounded-2xl border border-line/80 bg-[#f8fbff] p-3 sm:flex-row sm:items-start sm:p-4">
              <span
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pine text-xs font-bold text-white"
                aria-hidden="true"
              >
                {step.number}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-pine-deep">{step.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted sm:text-sm sm:leading-6">{step.detail}</p>
                {step.number === 1 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {guide.bankConfigured ? (
                      <button
                        type="button"
                        disabled={achBusy}
                        onClick={onDownloadAch}
                        className="inline-flex min-h-10 items-center justify-center rounded-full bg-pine px-4 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        {achBusy ? "Preparing…" : "Download .ach file"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenBankSetup}
                        className="inline-flex min-h-10 items-center justify-center rounded-full bg-pine px-4 text-xs font-semibold text-white"
                      >
                        Set up company bank details
                      </button>
                    )}
                  </div>
                ) : null}
                {step.number === 2 ? (
                  <p className="mt-2 inline-flex rounded-full bg-white px-3 py-1 text-xs font-medium text-pine-deep">
                    Recommended upload cutoff: {day(guide.achCutoffDate)}
                  </p>
                ) : null}
                {step.number === 3 ? (
                  <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 sm:text-sm">
                    <div className="rounded-xl bg-white px-3 py-2">
                      <dt className="text-muted">IRS EFTPS federal deposit</dt>
                      <dd className="font-semibold text-pine-deep">
                        {money(guide.federalDepositAmount)} · due {day(guide.federalDueDate)}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-white px-3 py-2">
                      <dt className="text-muted">State tax deposit (estimate)</dt>
                      <dd className="font-semibold text-pine-deep">{money(guide.stateDepositAmount)}</dd>
                    </div>
                    <p className="text-xs text-muted sm:col-span-2">{guide.federalRule}</p>
                    <a
                      href="https://www.eftps.gov"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center justify-center rounded-full border border-pine px-4 text-xs font-semibold text-pine-deep sm:justify-self-start"
                    >
                      Open EFTPS.gov
                    </a>
                  </dl>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
