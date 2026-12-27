"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
import { CorrectiveActionList, type CorrectiveActionView } from "@/components/CorrectiveActionList";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import {
  calculateEscalation,
  disciplinaryLevelLabel,
  offenseByCode,
  offenseTierLabel,
  offensesForTier,
  type DisciplinaryLevel,
  type OffenseTier,
} from "@/lib/corrective-discipline";
import { addDays, businessToday, formatDayLabel } from "@/lib/dates";

type Desk = {
  today: string;
  canIssue: boolean;
  standing: DisciplinaryLevel;
  standingLabel: string;
  actions: CorrectiveActionView[];
  employees: Array<{
    id: number;
    firstName: string;
    lastName: string;
    role: string;
    departmentName: string;
    status: string;
    standing: DisciplinaryLevel;
    standingLabel: string;
    activeCount: number;
  }>;
};

function standingTone(level: DisciplinaryLevel): "neutral" | "good" | "warn" | "bad" | "pine" {
  if (level === "level_0") return "good";
  if (level === "level_1") return "pine";
  if (level === "level_2") return "warn";
  return "bad";
}

function CorrectiveActionsDesk() {
  const access = useAccess();
  const allowed = canManageHiring(access);
  const search = useSearchParams();
  const presetEmployee = search.get("employeeId") ?? "";
  const [data, setData] = useState<Desk | null>(null);
  const [error, setError] = useState("");
  const [employeeId, setEmployeeId] = useState(presetEmployee);
  const [offenseTier, setOffenseTier] = useState<OffenseTier>("regular");
  const [offenseCode, setOffenseCode] = useState("regular_performance");
  const [incidentDate, setIncidentDate] = useState(businessToday());
  const [expiresOn, setExpiresOn] = useState(addDays(businessToday(), 365));
  const [notes, setNotes] = useState("");
  const [confirmTermination, setConfirmTermination] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function load() {
    const result = await api<Desk>("/api/corrective-actions");
    setData(result);
    setError("");
    if (!employeeId && result.employees[0]) setEmployeeId(String(result.employees[0].id));
  }

  useEffect(() => {
    if (!allowed) return;
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load corrective actions."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  useEffect(() => {
    if (presetEmployee) setEmployeeId(presetEmployee);
  }, [presetEmployee]);

  const selected = data?.employees.find((employee) => String(employee.id) === employeeId) ?? null;
  const preview = useMemo(() => {
    if (!selected || selected.status === "terminated") return null;
    return calculateEscalation(selected.standing, offenseTier);
  }, [selected, offenseTier]);
  const tierOffenses = offensesForTier(offenseTier);
  const selectedOffense = offenseByCode(offenseCode);

  const visibleActions = useMemo(() => {
    if (!data) return [];
    if (!employeeId) return data.actions;
    return data.actions.filter((action) => String(action.employeeId) === employeeId);
  }, [data, employeeId]);

  if (!allowed) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">Managers and company admins only</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Corrective actions stay with managers, company admins, and the payroll specialist.</p>
      </section>
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    if (selectedOffense?.requiresNote && notes.trim() === "") {
      setError("A custom note is required for this offense.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const result = await api<{ preview: { resultingLevel: DisciplinaryLevel; willTerminate: boolean } }>("/api/corrective-actions", {
        method: "POST",
        body: JSON.stringify({
          employeeId: selected.id,
          offenseTier,
          offenseCode,
          incidentDate,
          expiresOn,
          notes,
          confirmTermination,
        }),
      });
      setNotes("");
      setConfirmTermination(false);
      setNotice(
        result.preview.willTerminate
          ? `${selected.firstName} ${selected.lastName} is now terminated.`
          : `Write-up saved. Resulting standing: ${disciplinaryLevelLabel(result.preview.resultingLevel)}.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the corrective action.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Team"
        title="Corrective actions"
        description="Issue write-ups with automatic progressive discipline. Regular, moderate, and serious offenses escalate standing before you submit."
      />
      <ErrorBanner message={error} />
      {notice ? <p className="rounded-2xl bg-[#e5f3eb] px-4 py-3 text-sm font-medium text-leaf">{notice}</p> : null}

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(data?.employees ?? [])
          .filter((employee) => employee.status !== "inactive")
          .map((employee) => (
            <button
              key={employee.id}
              type="button"
              onClick={() => setEmployeeId(String(employee.id))}
              className={`rounded-3xl border p-4 text-left ${
                String(employee.id) === employeeId ? "border-pine bg-[#e7f1ff]" : "border-line bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-pine-deep">
                    {employee.firstName} {employee.lastName}
                  </p>
                  <p className="text-sm text-muted">
                    {employee.role} · {employee.departmentName}
                  </p>
                </div>
                <Badge tone={standingTone(employee.standing)}>{employee.standingLabel}</Badge>
              </div>
              <p className="mt-2 text-xs text-muted">
                {employee.activeCount} active {employee.activeCount === 1 ? "action" : "actions"}
              </p>
            </button>
          ))}
      </section>

      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Write-up</p>
        <h2 className="mt-1 font-display text-2xl text-pine-deep">Issue a corrective action</h2>
        <form className="mt-4 grid gap-3" onSubmit={(event) => void submit(event)}>
          <Field label="Employee">
            <select className={inputClass} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required>
              <option value="">Select an employee</option>
              {(data?.employees ?? [])
                .filter((employee) => employee.status !== "terminated" && employee.status !== "inactive")
                .map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.firstName} {employee.lastName} · {employee.standingLabel}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Severity tier">
            <select
              className={inputClass}
              value={offenseTier}
              onChange={(event) => {
                const next = event.target.value as OffenseTier;
                setOffenseTier(next);
                setOffenseCode(offensesForTier(next)[0]?.code ?? "");
                setConfirmTermination(false);
              }}
            >
              <option value="regular">Regular — accumulates one level at a time</option>
              <option value="moderate">Moderate — at least Level 2</option>
              <option value="serious">Serious / Severe — Level 3</option>
            </select>
          </Field>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium text-ink">Specific offense</legend>
            <p className="text-xs text-muted">
              {offenseTier === "regular"
                ? "Regular write-ups cover performance, attendance, and minor policy issues."
                : offenseTier === "moderate"
                  ? "Moderate write-ups cover food safety, sanitation, and repeated attendance or cash issues."
                  : "Serious offenses cover no-call/no-show, misconduct, theft, and major safety violations."}
            </p>
            <div className="grid gap-2">
              {tierOffenses.map((offense) => (
                <label
                  key={offense.code}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-3 py-3 text-sm ${
                    offenseCode === offense.code ? "border-pine bg-[#e7f1ff]" : "border-line bg-white"
                  }`}
                >
                  <input
                    className="mt-1"
                    type="radio"
                    name="offenseCode"
                    value={offense.code}
                    checked={offenseCode === offense.code}
                    onChange={() => setOffenseCode(offense.code)}
                  />
                  <span>
                    <span className="font-medium text-ink">{offense.label}</span>
                    {offense.requiresNote ? <span className="mt-1 block text-xs text-muted">Custom note required</span> : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Incident date">
              <input
                className={inputClass}
                type="date"
                required
                value={incidentDate}
                onChange={(event) => {
                  setIncidentDate(event.target.value);
                  setExpiresOn(addDays(event.target.value, 365));
                }}
              />
            </Field>
            <Field label="Active through">
              <input className={inputClass} type="date" required value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
            </Field>
          </div>
          <Field label={selectedOffense?.requiresNote ? "Custom note (required)" : "Notes"}>
            <textarea
              className={`${inputClass} min-h-24 py-2`}
              maxLength={2000}
              required={selectedOffense?.requiresNote === true}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

          {selected && preview ? (
            <div className={`rounded-2xl px-4 py-3 text-sm ${preview.willTerminate ? "bg-[#f8e4e1] text-alert" : "bg-paper text-ink"}`}>
              <p className="font-medium">
                Current standing: {selected.standingLabel}. {selectedOffense ? `${selectedOffense.label} · ` : ""}
                {offenseTierLabel(offenseTier)} will result in {disciplinaryLevelLabel(preview.resultingLevel)}.
              </p>
              {preview.willTerminate ? (
                <label className="mt-3 flex items-start gap-2">
                  <input
                    className="mt-1"
                    type="checkbox"
                    checked={confirmTermination}
                    onChange={(event) => setConfirmTermination(event.target.checked)}
                  />
                  <span>I understand this write-up will terminate {selected.firstName} {selected.lastName} and end portal access.</span>
                </label>
              ) : (
                <p className="mt-1 text-muted">The resulting level is calculated from currently active write-ups before this one is saved.</p>
              )}
            </div>
          ) : null}

          <Button
            type="submit"
            disabled={
              busy ||
              !selected ||
              !selectedOffense ||
              (selectedOffense.requiresNote && notes.trim() === "") ||
              (preview?.willTerminate === true && !confirmTermination)
            }
            variant={preview?.willTerminate ? "danger" : "primary"}
          >
            {preview?.willTerminate ? "Issue write-up and terminate" : "Issue write-up"}
          </Button>
        </form>
      </section>

      <section className="rounded-3xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">History</p>
            <h2 className="mt-1 font-display text-2xl text-pine-deep">
              {selected ? `${selected.firstName} ${selected.lastName}` : "All write-ups"}
            </h2>
            {selected ? (
              <p className="mt-1 text-sm text-muted">
                Standing {selected.standingLabel}
                {data?.today ? ` · as of ${formatDayLabel(data.today)}` : ""}
              </p>
            ) : null}
          </div>
          {selected ? (
            <Link href={`/directory/${selected.id}`} className="text-sm font-medium text-pine">
              Open employee record
            </Link>
          ) : null}
        </div>
        <div className="mt-4">
          <CorrectiveActionList
            actions={visibleActions}
            showEmployee={!employeeId}
            emptyTitle="No corrective actions on file"
            emptyBody="This person has a clear record. Issue a write-up above if progressive discipline is needed."
            onDecline={(id, witnessNote) => {
              void api(`/api/corrective-actions/${id}/decline`, {
                method: "POST",
                body: JSON.stringify({ witnessNote }),
              })
                .then(() => load())
                .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not record the declined signature."));
            }}
          />
        </div>
      </section>
    </div>
  );
}

export default function CorrectiveActionsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading corrective actions…</p>}>
      <CorrectiveActionsDesk />
    </Suspense>
  );
}
