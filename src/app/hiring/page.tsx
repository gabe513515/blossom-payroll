"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { api, money } from "@/lib/api";
import type { Candidate, Department, JobOpening, JobRole, OnboardingTask } from "@/lib/types";
import { canManageHiring, useAccess } from "@/components/AccessProvider";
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
  const [openings, setOpenings] = useState<JobOpening[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<JobRole[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [tasks, setTasks] = useState<OnboardingTask[]>([]);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<JobOpening | null>(null);
  const [openingDraft, setOpeningDraft] = useState<OpeningDraft>(emptyOpening(0));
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
      }>("/api/hiring");
      setOpenings(result.openings);
      setDepartments(result.departments);
      setRoles(result.roles ?? []);
      setCandidates(result.candidates);
      setTasks(result.onboarding);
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

  async function hire(candidate: Candidate) {
    try {
      await api(`/api/candidates/${candidate.id}/hire`, { method: "POST", body: JSON.stringify({}) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not hire the candidate.");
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
        description="Post openings, move candidates to offer, and finish onboarding."
        actions={
          <>
            <Button variant="secondary" onClick={startPost}>
              <Plus size={16} />
              Post job
            </Button>
            <Button onClick={() => setAdding(true)} disabled={openOpenings.length === 0}>
              <Plus size={16} />
              Add candidate
            </Button>
          </>
        }
      />
      <ErrorBanner message={error} />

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
                        {candidate.stage === "offer" ? (
                          <Button onClick={() => void hire(candidate)}>Hire and start onboarding</Button>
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
                          <span className="block text-xs text-muted">{task.detail}</span>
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
