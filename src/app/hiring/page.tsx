"use client";
import { asPayFrequency } from "@/lib/pay-schedule";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { api, money } from "@/lib/api";
import type { Candidate, Department, JobOpening, JobRole, OnboardingTask, PayFrequency } from "@/lib/types";
import { canManageHiring, canRunPayroll, useAccess } from "@/components/AccessProvider";
import {
  emptyOfferDraft,
  i9Label,
  OfferEmailModal,
  OfferFormModal,
  onboardingLabel,
  resendOffer,
  sendOffer,
  statusTone,
  type HireOffer,
  type OfferDraft,
  type OfferEmailResult,
} from "@/components/OfferDesk";
import { VerificationPanel, type VerificationRecord } from "@/components/VerificationPanel";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

const STAGES: Candidate["stage"][] = ["applied", "interview", "offer", "hired", "declined"];

type OpeningDraft = {
  title: string;
  departmentId: number;
  payMin: string;
  payMax: string;
  summary: string;
  status: JobOpening["status"];
};

const emptyOpening = (departmentId: number): OpeningDraft => ({
  title: "",
  departmentId,
  payMin: "",
  payMax: "",
  summary: "",
  status: "open",
});

export default function HiringPage() {
  const access = useAccess();
  if (!canManageHiring(access)) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">Hiring is for management</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Job postings, candidates, and onboarding stay with company admins, managers, and the payroll specialist.
        </p>
      </section>
    );
  }
  return <HiringDesk />;
}

function HiringDesk() {
  const access = useAccess();
  const hidePay = !canRunPayroll(access);
  const [openings, setOpenings] = useState<JobOpening[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<JobRole[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [tasks, setTasks] = useState<OnboardingTask[]>([]);
  const [offers, setOffers] = useState<HireOffer[]>([]);
  const [records, setRecords] = useState<VerificationRecord[]>([]);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<JobOpening | null>(null);
  const [openingDraft, setOpeningDraft] = useState<OpeningDraft>(emptyOpening(0));
  const [offerDraft, setOfferDraft] = useState<OfferDraft | null>(null);
  const [emailResult, setEmailResult] = useState<OfferEmailResult | null>(null);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [savingOffer, setSavingOffer] = useState(false);
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [progress, setProgress] = useState<Array<{ employeeId: number; employeeName: string; percent: number; completed: number; total: number; steps?: Array<{ key: string; label: string; done: boolean }> }>>([]);
  const [careersPath, setCareersPath] = useState("");
  const [copied, setCopied] = useState("");
  const [draft, setDraft] = useState({
    openingId: 0,
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    notes: "",
  });

  async function load() {
    try {
      const result = await api<{
        openings: JobOpening[];
        candidates: Candidate[];
        onboarding: OnboardingTask[];
        departments: Department[];
        roles: JobRole[];
        offers: HireOffer[];
        records: VerificationRecord[];
        paySchedule?: PayFrequency;
        progress?: Array<{ employeeId: number; employeeName: string; percent: number; completed: number; total: number; steps?: Array<{ key: string; label: string; done: boolean }> }>;
        careersPath?: string;
      }>("/api/hiring");
      setOpenings(result.openings);
      setDepartments(result.departments);
      setRoles(result.roles ?? []);
      setCandidates(result.candidates);
      setTasks(result.onboarding);
      setOffers(result.offers ?? []);
      setRecords(result.records ?? []);
      setPaySchedule(asPayFrequency(result.paySchedule));
      setProgress(result.progress ?? []);
      setCareersPath(result.careersPath ?? "");
      setError("");
      const firstOpen = result.openings.find((opening) => opening.status === "open");
      setDraft((current) => ({
        ...current,
        openingId: result.openings.some((opening) => opening.id === current.openingId && opening.status === "open")
          ? current.openingId
          : (firstOpen?.id ?? 0),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load hiring.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const onboardingPeople = useMemo(() => {
    const groups = new Map<number, OnboardingTask[]>();
    for (const task of tasks) {
      groups.set(task.employeeId, [...(groups.get(task.employeeId) ?? []), task]);
    }
    return [...groups.entries()].map(([employeeId, items]) => ({
      employeeId,
      name: items[0]?.employeeName ?? "Employee",
      items,
      done: items.filter((item) => item.done).length,
    }));
  }, [tasks]);

  function startPost() {
    const role = roles[0];
    setOpeningDraft({
      ...emptyOpening(role?.departmentId ?? departments[0]?.id ?? 0),
      title: role?.name ?? "",
      payMin: role ? role.defaultPayRate.toFixed(2) : "",
      payMax: role ? (role.defaultPayRate + 2).toFixed(2) : "",
    });
    setPosting(true);
    setEditing(null);
  }

  function startEdit(opening: JobOpening) {
    setOpeningDraft({
      title: opening.title,
      departmentId: opening.departmentId,
      payMin: String(opening.payMin),
      payMax: String(opening.payMax),
      summary: opening.summary,
      status: opening.status,
    });
    setEditing(opening);
    setPosting(false);
  }

  async function saveOpening() {
    const payload = {
      title: openingDraft.title,
      departmentId: openingDraft.departmentId,
      payMin: Number(openingDraft.payMin),
      payMax: Number(openingDraft.payMax),
      summary: openingDraft.summary,
      status: openingDraft.status,
    };
    try {
      if (editing) {
        await api(`/api/openings/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/api/openings", { method: "POST", body: JSON.stringify(payload) });
      }
      setPosting(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the job posting.");
    }
  }

  async function setOpeningStatus(opening: JobOpening, status: JobOpening["status"]) {
    try {
      await api(`/api/openings/${opening.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the job posting.");
    }
  }

  async function addCandidate() {
    try {
      await api("/api/candidates", { method: "POST", body: JSON.stringify(draft) });
      setAdding(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the candidate.");
    }
  }

  async function move(candidate: Candidate, stage: Candidate["stage"]) {
    try {
      await api(`/api/candidates/${candidate.id}`, { method: "PATCH", body: JSON.stringify({ stage }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the candidate.");
    }
  }

  function startOffer(candidate?: Candidate) {
    const opening = candidate ? openings.find((item) => item.id === candidate.openingId) : undefined;
    const role = roles.find((item) => item.name === opening?.title) ?? roles[0];
    setOfferDraft({
      ...emptyOfferDraft(role, opening?.departmentId ?? departments[0]?.id ?? 0, new Date().toISOString().slice(0, 10), paySchedule),
      firstName: candidate?.firstName ?? "",
      lastName: candidate?.lastName ?? "",
      email: candidate?.email ?? "",
      phone: candidate?.phone ?? "",
      payRate: hidePay ? (role?.defaultPayRate || 16).toFixed(2) : (opening?.payMin ?? role?.defaultPayRate ?? 16).toFixed(2),
      candidateId: candidate?.id,
    });
  }

  async function submitOffer() {
    if (!offerDraft) return;
    setSavingOffer(true);
    try {
      const result = offerDraft.candidateId
        ? await api<OfferEmailResult>(`/api/candidates/${offerDraft.candidateId}/hire`, {
            method: "POST",
            body: JSON.stringify({
              payRate: Number(offerDraft.payRate),
              payFrequency: offerDraft.payFrequency,
              startDate: offerDraft.startDate,
              customMessage: offerDraft.customMessage,
            }),
          })
        : await sendOffer(offerDraft);
      setOfferDraft(null);
      setEmailResult(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the offer letter.");
    } finally {
      setSavingOffer(false);
    }
  }

  async function resend(offer: HireOffer) {
    try {
      const result = await resendOffer(offer.id);
      setEmailResult(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the offer.");
    }
  }

  async function toggle(task: OnboardingTask) {
    try {
      await api(`/api/onboarding/${task.id}`, { method: "PATCH", body: JSON.stringify({ done: !task.done }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update onboarding.");
    }
  }

  const openOpenings = openings.filter((opening) => opening.status === "open");

  return (
    <div>
      <PageHeader
        eyebrow="Hiring"
        title="Hiring and onboarding"
        description="Post openings, share a public careers link, review applications, send offer letters, and verify Form I-9."
        actions={
          <>
            <Button variant="secondary" onClick={startPost}>
              <Plus size={16} />
              Post job
            </Button>
            <Button variant="secondary" onClick={() => startOffer()} disabled={roles.length === 0}>
              Send offer
            </Button>
            <Button onClick={() => setAdding(true)} disabled={openOpenings.length === 0}>
              <Plus size={16} />
              Add candidate
            </Button>
          </>
        }
      />
      <ErrorBanner message={error} />
      {careersPath ? (
        <section className="mb-5 rounded-3xl border border-line bg-card p-4">
          <h2 className="font-medium">Public careers page</h2>
          <p className="mt-1 text-sm text-muted">Share this link so applicants can apply with no login. Applications appear below, ready for a one-click offer letter.</p>
          <p className="mt-2 break-all text-sm text-pine-deep">{typeof window === "undefined" ? careersPath : `${window.location.origin}${careersPath}`}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                const url = `${window.location.origin}${careersPath}`;
                void navigator.clipboard.writeText(url).then(() => setCopied("Careers link copied."));
              }}
            >
              Copy careers link
            </Button>
            <a href={careersPath} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm">
              Open careers page
            </a>
          </div>
          {copied ? <p className="mt-2 text-sm text-muted">{copied}</p> : null}
        </section>
      ) : null}

      {openings.length === 0 ? (
        <p className="mb-5 rounded-3xl border border-line bg-card p-4 text-sm text-muted">No job postings yet. Post a job to start hiring.</p>
      ) : (
        <div className="mb-5 grid gap-3 md:grid-cols-2">
          {openings.map((opening) => (
            <section key={opening.id} className="rounded-3xl border border-line bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-2xl text-pine-deep">{opening.title}</h2>
                  <p className="text-sm text-muted">
                    {opening.departmentName} · {money(opening.payMin)}–{money(opening.payMax)}
                  </p>
                </div>
                <Badge tone={opening.status === "open" ? "good" : "neutral"}>{opening.status}</Badge>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted">{opening.summary}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {opening.status === "open" ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const url = `${window.location.origin}/apply/${opening.id}`;
                      void navigator.clipboard.writeText(url).then(() => setCopied(`Apply link copied for ${opening.title}.`));
                    }}
                  >
                    Copy apply link
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => startEdit(opening)}>
                  Edit
                </Button>
                {opening.status === "open" ? (
                  <Button variant="ghost" onClick={() => void setOpeningStatus(opening, "closed")}>
                    Close
                  </Button>
                ) : (
                  <Button variant="ghost" onClick={() => void setOpeningStatus(opening, "open")}>
                    Reopen
                  </Button>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="mb-5 grid gap-3">
        {STAGES.map((stage) => {
          const people = candidates.filter((candidate) => candidate.stage === stage);
          if (people.length === 0) return null;
          return (
            <section key={stage} className="rounded-3xl border border-line bg-card p-4">
              <h2 className="mb-3 font-medium capitalize">{stage}</h2>
              <div className="grid gap-3">
                {people.map((candidate) => (
                  <article key={candidate.id} className="rounded-2xl bg-paper p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {candidate.firstName} {candidate.lastName}
                        </p>
                        <p className="text-xs text-muted">
                          {candidate.openingTitle} · {candidate.email}
                        </p>
                      </div>
                      {candidate.employeeId ? (
                        <Link href={`/directory/${candidate.employeeId}`} className="text-sm text-pine">
                          Open record
                        </Link>
                      ) : null}
                    </div>
                    {candidate.notes ? <p className="mt-2 text-sm text-muted">{candidate.notes}</p> : null}
                    {candidate.stage !== "hired" && candidate.stage !== "declined" ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {candidate.stage === "applied" ? (
                          <Button variant="secondary" onClick={() => void move(candidate, "interview")}>
                            Interview
                          </Button>
                        ) : null}
                        {candidate.stage === "interview" ? (
                          <Button variant="secondary" onClick={() => void move(candidate, "offer")}>
                            Make offer
                          </Button>
                        ) : null}
                        {candidate.stage === "applied" || candidate.stage === "interview" || candidate.stage === "offer" ? (
                          <Button onClick={() => startOffer(candidate)}>Send offer letter</Button>
                        ) : null}
                        <Button variant="ghost" onClick={() => void move(candidate, "declined")}>
                          Decline
                        </Button>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <section className="mb-5 rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">Offer letters and onboarding</h2>
        {offers.length === 0 ? (
          <p className="text-sm text-muted">No offer letters have been sent yet.</p>
        ) : (
          <div className="grid gap-3">
            {offers.map((offer) => {
              const record = records.find((item) => item.employeeId === offer.employeeId);
              return (
                <article key={offer.id} className="rounded-2xl bg-paper p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {offer.firstName} {offer.lastName}
                      </p>
                      <p className="text-xs text-muted">
                        {offer.email} · {offer.role} · {offer.emailStatus === "sent" ? "Email sent" : offer.emailStatus === "failed" ? "Email failed" : "Preview / copy link"}
                        {offer.status === "offer_declined" && offer.declineReason ? ` · ${offer.declineReason}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={statusTone(record?.onboardingStatus ?? offer.status)}>{onboardingLabel(record?.onboardingStatus ?? offer.status)}</Badge>
                      <Badge tone={statusTone(record?.i9Status)}>I-9 {i9Label(record?.i9Status)}</Badge>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {offer.employeeId ? (
                      <Button variant="secondary" onClick={() => setReviewId(offer.employeeId)}>
                        {record?.i9Status === "section_1_complete" ? "Verify I-9 (Section 2)" : "Review verification"}
                      </Button>
                    ) : null}
                    <Button variant="ghost" onClick={() => void resend(offer)}>
                      Resend offer
                    </Button>
                    <a
                      href={`/api/offers/${offer.id}/letter`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep"
                    >
                      View / print offer letter
                    </a>
                    {offer.employeeId ? (
                      <Link href={`/directory/${offer.employeeId}`} className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-pine">
                        Open record
                      </Link>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mb-5 rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">Automatic onboarding checklist</h2>
        {progress.length === 0 ? <p className="text-sm text-muted">No employee onboarding records yet.</p> : null}
        <div className="grid gap-3">
          {progress.map((row) => (
            <article key={row.employeeId}>
              <div className="mb-1 flex justify-between text-sm">
                <span>{row.employeeName}</span>
                <span>
                  {row.completed}/{row.total}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-paper">
                <div className="h-full bg-pine" style={{ width: `${row.percent}%` }} />
              </div>
              {row.steps ? (
                <ul className="mt-2 grid gap-1 text-xs text-muted">
                  {row.steps.map((step) => (
                    <li key={step.key}>
                      {step.done ? "Done" : "Open"} · {step.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      <section className="mb-5 rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">Onboarding and I-9 status</h2>
        <div className="grid gap-2">
          {records.map((record) => (
            <button
              key={record.employeeId}
              type="button"
              onClick={() => setReviewId(record.employeeId)}
              className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-3 py-3 text-left"
            >
              <span>
                <span className="block font-medium">
                  {record.firstName} {record.lastName}
                </span>
                <span className="block text-xs text-muted">{record.role}</span>
              </span>
              <span className="flex flex-wrap justify-end gap-2">
                <Badge tone={statusTone(record.onboardingStatus)}>{onboardingLabel(record.onboardingStatus)}</Badge>
                <Badge tone={statusTone(record.i9Status)}>I-9 {i9Label(record.i9Status)}</Badge>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-card p-4">
        <h2 className="mb-3 font-medium">Onboarding checklists</h2>
        {onboardingPeople.length === 0 ? (
          <p className="text-sm text-muted">No onboarding checklists are open.</p>
        ) : (
          <div className="grid gap-4">
            {onboardingPeople.map((person) => (
              <article key={person.employeeId}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <Link href={`/directory/${person.employeeId}`} className="font-medium text-pine">
                    {person.name}
                  </Link>
                  <Badge tone={person.done === person.items.length ? "good" : "warn"}>
                    {person.done}/{person.items.length}
                  </Badge>
                </div>
                <ul className="grid gap-2">
                  {person.items.map((task) => (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() => void toggle(task)}
                        className="flex w-full items-start gap-3 rounded-2xl bg-paper px-3 py-3 text-left"
                      >
                        <span className={`mt-0.5 grid h-5 w-5 place-items-center rounded-full text-xs ${task.done ? "bg-pine text-white" : "border border-line bg-white"}`}>
                          {task.done ? "✓" : ""}
                        </span>
                        <span>
                          <span className="block text-sm font-medium">{task.title}</span>
                          <span className="block text-xs text-muted">
                            {task.title === "I-9 Verification" && !task.done
                              ? "Incomplete until a manager verifies Form I-9 Section 2."
                              : task.detail}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </section>

      {posting || editing ? (
        <Modal title={editing ? "Edit job posting" : "Post job"} onClose={() => { setPosting(false); setEditing(null); }}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveOpening();
            }}
          >
            <Field label="Role">
              <select
                className={inputClass}
                value={openingDraft.title}
                onChange={(event) => {
                  const title = event.target.value;
                  const role = roles.find((item) => item.name === title);
                  setOpeningDraft({
                    ...openingDraft,
                    title,
                    departmentId: role?.departmentId ?? openingDraft.departmentId,
                    payMin: openingDraft.payMin || (role ? role.defaultPayRate.toFixed(2) : ""),
                    payMax: openingDraft.payMax || (role ? (role.defaultPayRate + 2).toFixed(2) : ""),
                  });
                }}
              >
                <option value="">Choose a company role</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.name}>
                    {role.name}
                  </option>
                ))}
                {openingDraft.title && !roles.some((role) => role.name === openingDraft.title) ? (
                  <option value={openingDraft.title}>{openingDraft.title}</option>
                ) : null}
              </select>
            </Field>
            <Field label="Department">
              <select
                className={inputClass}
                value={openingDraft.departmentId}
                onChange={(event) => setOpeningDraft({ ...openingDraft, departmentId: Number(event.target.value) })}
              >
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pay min">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={openingDraft.payMin}
                  onChange={(event) => setOpeningDraft({ ...openingDraft, payMin: event.target.value })}
                />
              </Field>
              <Field label="Pay max">
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={openingDraft.payMax}
                  onChange={(event) => setOpeningDraft({ ...openingDraft, payMax: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Summary">
              <textarea
                className={`${inputClass} min-h-24 py-2`}
                value={openingDraft.summary}
                onChange={(event) => setOpeningDraft({ ...openingDraft, summary: event.target.value })}
              />
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={openingDraft.status}
                onChange={(event) => setOpeningDraft({ ...openingDraft, status: event.target.value === "closed" ? "closed" : "open" })}
              >
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            </Field>
            <Button type="submit">{editing ? "Save posting" : "Post job"}</Button>
          </form>
        </Modal>
      ) : null}

      {offerDraft ? (
        <OfferFormModal
          title={offerDraft.candidateId ? "Send candidate offer" : "Send offer letter"}
          draft={offerDraft}
          roles={roles}
          departments={departments}
          hidePay={hidePay}
          saving={savingOffer}
          onChange={setOfferDraft}
          onClose={() => setOfferDraft(null)}
          onSubmit={() => void submitOffer()}
        />
      ) : null}

      {emailResult ? <OfferEmailModal result={emailResult} onClose={() => setEmailResult(null)} /> : null}

      {reviewId ? (
        <Modal title="Onboarding verification" onClose={() => setReviewId(null)}>
          <VerificationPanel employeeId={reviewId} onUpdated={() => void load()} />
        </Modal>
      ) : null}

      {adding ? (
        <Modal title="Add candidate" onClose={() => setAdding(false)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void addCandidate();
            }}
          >
            <Field label="Opening">
              <select
                className={inputClass}
                value={draft.openingId}
                onChange={(event) => setDraft({ ...draft, openingId: Number(event.target.value) })}
              >
                {openOpenings.map((opening) => (
                  <option key={opening.id} value={opening.id}>
                    {opening.title}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <input className={inputClass} value={draft.firstName} onChange={(event) => setDraft({ ...draft, firstName: event.target.value })} />
              </Field>
              <Field label="Last name">
                <input className={inputClass} value={draft.lastName} onChange={(event) => setDraft({ ...draft, lastName: event.target.value })} />
              </Field>
            </div>
            <Field label="Email">
              <input className={inputClass} type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
            </Field>
            <Field label="Phone">
              <input className={inputClass} value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
            </Field>
            <Field label="Notes">
              <textarea className={`${inputClass} min-h-20 py-2`} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </Field>
            <Button type="submit">Save candidate</Button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
