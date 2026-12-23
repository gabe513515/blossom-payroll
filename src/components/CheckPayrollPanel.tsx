"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Send } from "lucide-react";
import { api, money } from "@/lib/api";
import { formatRange } from "@/lib/dates";
import { Badge, Button } from "@/components/ui";
import { PAYROLL_RUN_NOTICE } from "@/lib/legal-disclosures";

export type CheckStatusResponse = {
  configured: boolean;
  environment: "sandbox" | "production" | null;
  webhookConfigured: boolean;
  setupNote: string;
  linked: boolean;
  company: {
    checkCompanyId: string | null;
    onboardingStatus: string;
    bankStatus: string;
    taxStatus: string;
    updatedAt: string | null;
  };
  workplaceReady: boolean;
  employees: { active: number; synced: number };
  runs: Array<{
    id: number;
    start: string;
    end: string;
    frequency: string;
    status: string;
    netTotal: number;
    checkPayrollId: string | null;
    checkPayrollStatus: string | null;
  }>;
  refreshError: string;
};

const SUBMITTED = new Set(["pending", "processing", "paid", "partially_paid"]);

function statusLabel(value: string): string {
  return value.replace(/_/g, " ");
}

function toneFor(value: string): "neutral" | "good" | "warn" | "bad" {
  if (value === "completed" || value === "paid") return "good";
  if (value === "blocking" || value === "failed") return "bad";
  if (value === "not_started") return "neutral";
  return "warn";
}

export function CheckPayrollPanel({ currentRunId }: { currentRunId: number | null }) {
  const [status, setStatus] = useState<CheckStatusResponse | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [onboardingUrl, setOnboardingUrl] = useState("");
  const [busy, setBusy] = useState<"" | "refresh" | "onboard" | "run">("");

  const load = useCallback(async () => {
    try {
      const result = await api<CheckStatusResponse>("/api/payroll/check/status");
      setStatus(result);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Check status.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function refresh() {
    setBusy("refresh");
    await load();
    setBusy("");
  }

  async function onboard() {
    setBusy("onboard");
    setError("");
    setNote("");
    try {
      const result = await api<{ onboardingUrl: string; employeesSynced: number; workplaceReady: boolean }>(
        "/api/payroll/check/onboard",
        { method: "POST", body: JSON.stringify({}) },
      );
      setOnboardingUrl(result.onboardingUrl);
      setNote(
        "Synced " + result.employeesSynced + " active employee" + (result.employeesSynced === 1 ? "" : "s") +
          " to Check. Finish bank, tax, and filing authorization setup in Check onboarding." +
          (result.workplaceReady ? "" : " Check still needs a workplace (work location) before payroll can be submitted."),
      );
      window.open(result.onboardingUrl, "_blank", "noopener,noreferrer");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Check onboarding.");
    } finally {
      setBusy("");
    }
  }

  async function submitRun(runId: number) {
    setBusy("run");
    setError("");
    setNote("");
    try {
      const result = await api<{ note: string; checkPayrollStatus: string }>("/api/payroll/check/run", {
        method: "POST",
        body: JSON.stringify({ runId }),
      });
      setNote(result.note);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit this payroll to Check.");
    } finally {
      setBusy("");
    }
  }

  const readiness = !status
    ? null
    : !status.configured
      ? { label: "Not configured yet", tone: "neutral" as const }
      : status.environment === "production"
        ? { label: "Live (production)", tone: "good" as const }
        : { label: "Sandbox (test mode)", tone: "pine" as const };

  const currentRun = status?.runs.find((run) => run.id === currentRunId) ?? null;
  const connected = Boolean(status?.configured && status.linked);

  return (
    <section className="mb-4 rounded-3xl border border-line bg-card p-4" aria-labelledby="check-panel-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="check-panel-title" className="font-medium">
            Direct Deposit &amp; Tax Filing (Check)
          </h2>
          <p className="mt-1 text-xs text-muted">
            Check can move payroll by ACH direct deposit and file federal and state payroll taxes once your company finishes
            Check onboarding. Until then, use the bank ACH (.ach) file and the tax worksheets below.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {readiness ? <Badge tone={readiness.tone === "pine" ? "pine" : readiness.tone}>{readiness.label}</Badge> : null}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={busy !== ""}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-white px-3 text-xs"
            aria-label="Refresh Check status"
          >
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </div>

      {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
      {note ? <p className="mt-3 text-sm text-muted">{note}</p> : null}

      {!status ? (
        <p className="mt-3 text-sm text-muted">Checking direct deposit readiness…</p>
      ) : !status.configured ? (
        <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-ink" role="note">
            <strong>Employer reminder:</strong> {status.setupNote || PAYROLL_RUN_NOTICE}
          </p>
      ) : (
        <>
          {status.environment !== "production" ||
          !status.linked ||
          status.company.onboardingStatus !== "completed" ? (
            <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-ink" role="note">
              <strong>Employer reminder:</strong> {PAYROLL_RUN_NOTICE}
            </p>
          ) : null}
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-2xl bg-paper px-3 py-2">
              <dt className="text-xs text-muted">Check onboarding</dt>
              <dd className="mt-1">
                <Badge tone={toneFor(status.linked ? status.company.onboardingStatus : "not_started")}>
                  {status.linked ? statusLabel(status.company.onboardingStatus) : "not linked"}
                </Badge>
              </dd>
            </div>
            <div className="rounded-2xl bg-paper px-3 py-2">
              <dt className="text-xs text-muted">Bank account (ACH funding)</dt>
              <dd className="mt-1">
                <Badge tone={toneFor(status.linked ? status.company.bankStatus : "not_started")}>
                  {status.linked ? statusLabel(status.company.bankStatus) : "not linked"}
                </Badge>
              </dd>
            </div>
            <div className="rounded-2xl bg-paper px-3 py-2">
              <dt className="text-xs text-muted">Tax setup &amp; filing authorization</dt>
              <dd className="mt-1">
                <Badge tone={toneFor(status.linked ? status.company.taxStatus : "not_started")}>
                  {status.linked ? statusLabel(status.company.taxStatus) : "not linked"}
                </Badge>
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted">
            Employees synced to Check: {status.employees.synced} of {status.employees.active} active W-2 employees.
            {status.environment === "sandbox" ? " Sandbox mode: no real money moves and no real filings are made." : ""}
            {status.webhookConfigured ? "" : " Status webhooks are off until CHECK_WEBHOOK_SECRET is set; use Refresh instead."}
          </p>
          {status.refreshError ? <p className="mt-2 text-xs text-alert">{status.refreshError}</p> : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void onboard()} disabled={busy !== ""}>
              <ExternalLink size={15} />
              {busy === "onboard" ? "Opening Check…" : status.linked ? "Continue Check onboarding" : "Set up with Check"}
            </Button>
            {onboardingUrl ? (
              <a href={onboardingUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-pine underline">
                Open Check onboarding link
              </a>
            ) : null}
            {connected && currentRun ? (
              SUBMITTED.has(currentRun.checkPayrollStatus ?? "") ? (
                <Badge tone={toneFor(currentRun.checkPayrollStatus ?? "")}>
                  This run: submitted to Check ({statusLabel(currentRun.checkPayrollStatus ?? "")})
                </Badge>
              ) : (
                <Button onClick={() => void submitRun(currentRun.id)} disabled={busy !== ""}>
                  <Send size={15} />
                  {busy === "run" ? "Submitting…" : "Submit via Check"}
                </Button>
              )
            ) : null}
          </div>

          {connected && status.runs.some((run) => run.checkPayrollId) ? (
            <ul className="mt-3 grid gap-1 text-xs text-muted">
              {status.runs
                .filter((run) => run.checkPayrollId)
                .map((run) => (
                  <li key={run.id}>
                    {formatRange(run.start, run.end)} · Net {money(run.netTotal)} · Check status:{" "}
                    {statusLabel(run.checkPayrollStatus ?? "unknown")}
                  </li>
                ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}
