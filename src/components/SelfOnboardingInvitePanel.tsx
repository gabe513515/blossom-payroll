"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type RosterEmployee = { id: number; firstName: string; lastName: string; email: string; status: string };

type Invite = {
  id: number;
  employeeId: number;
  employeeName: string;
  email: string;
  status: "pending" | "completed" | "expired" | "revoked";
  expiresAt: string;
  emailedAt: string | null;
};

const STATUS_LABEL: Record<Invite["status"], string> = {
  pending: "Waiting on new hire",
  completed: "Completed",
  expired: "Expired",
  revoked: "Revoked",
};

export function SelfOnboardingInvitePanel() {
  const [open, setOpen] = useState(false);
  const [employees, setEmployees] = useState<RosterEmployee[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("7");
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    Promise.all([
      api<{ employees: RosterEmployee[] }>("/api/employees"),
      api<{ invites: Invite[] }>("/api/self-onboarding-invites"),
    ])
      .then(([roster, list]) => {
        setEmployees(roster.employees.filter((e) => e.status !== "terminated" && e.status !== "inactive"));
        setInvites(list.invites);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load employees."));
  }, [open]);

  async function create() {
    setBusy(true);
    setError("");
    setNote("");
    setLink("");
    try {
      const result = await api<{ onboardingUrl: string; emailStatus: string }>("/api/self-onboarding-invites", {
        method: "POST",
        body: JSON.stringify({
          employeeId: Number(employeeId),
          email: email.trim() || undefined,
          sendEmail: sendEmail && Boolean(email.trim()),
          expiresInDays: Number(days),
        }),
      });
      setLink(result.onboardingUrl);
      setNote(
        sendEmail && email.trim()
          ? result.emailStatus === "sent"
            ? "Secure link created and emailed to " + email.trim() + "."
            : "Secure link created. The email could not be sent (" + result.emailStatus + "), so copy the link and share it."
          : "Secure link created. Copy it and share it with your new hire.",
      );
      const list = await api<{ invites: Invite[] }>("/api/self-onboarding-invites");
      setInvites(list.invites);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the self-onboarding link.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(inviteId: number) {
    setError("");
    try {
      const result = await api<{ invites: Invite[] }>("/api/self-onboarding-invites", {
        method: "DELETE",
        body: JSON.stringify({ inviteId }),
      });
      setInvites(result.invites);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke the link.");
    }
  }

  const field = "min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base";

  return (
    <section className="mb-5 rounded-3xl border border-line bg-white p-4 sm:p-5" aria-labelledby="self-onboarding-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="self-onboarding-title" className="font-display text-xl text-pine-deep">
            New hire self-onboarding
          </h2>
          <p className="mt-1 text-sm text-muted">
            Send a secure, expiring link so a new hire fills in their own legal name, address, emergency contact, W-4, I-9, and
            direct deposit. No password needed.
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-sm font-semibold text-white"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Hide" : "Create self-onboarding link"}
        </button>
      </div>

      {open ? (
        <div className="mt-4 grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium text-pine-deep">
              New hire
              <select
                className={field}
                value={employeeId}
                onChange={(event) => {
                  const id = event.target.value;
                  setEmployeeId(id);
                  const employee = employees.find((e) => String(e.id) === id);
                  setEmail(employee?.email ?? "");
                }}
              >
                <option value="">Choose an employee</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.firstName} {employee.lastName}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-pine-deep">
              Email (optional)
              <input className={field} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="newhire@example.com" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-pine-deep">
              Link expires in
              <select className={field} value={days} onChange={(event) => setDays(event.target.value)}>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
                <option value="14">14 days</option>
                <option value="30">30 days</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm sm:mt-6">
              <input type="checkbox" className="h-5 w-5" checked={sendEmail} onChange={(event) => setSendEmail(event.target.checked)} />
              Email the link to the new hire
            </label>
          </div>
          <button
            type="button"
            disabled={busy || !employeeId}
            onClick={() => void create()}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white disabled:opacity-60 sm:justify-self-start"
          >
            {busy ? "Creating…" : "Generate secure link"}
          </button>

          {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
          {note ? <p role="status" className="text-sm text-pine-deep">{note}</p> : null}
          {link ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-[#f4f8ff] p-3 sm:flex-row sm:items-center">
              <input readOnly aria-label="Self-onboarding link" className={field + " min-w-0 flex-1 text-sm"} value={link} onFocus={(e) => e.currentTarget.select()} />
              <button
                type="button"
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(link)
                    .then(() => setNote("Link copied."))
                    .catch(() => setNote("Copy failed. Select the link and copy it manually."));
                }}
              >
                Copy link
              </button>
            </div>
          ) : null}

          {invites.length > 0 ? (
            <ul className="grid gap-2">
              {invites.slice(0, 10).map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-pine-deep">{invite.employeeName}</span>
                    <span className="block text-xs text-muted">
                      {STATUS_LABEL[invite.status]} · expires {new Date(invite.expiresAt).toLocaleDateString("en-US")}
                      {invite.emailedAt ? " · emailed" : ""}
                    </span>
                  </span>
                  {invite.status === "pending" ? (
                    <button
                      type="button"
                      className="inline-flex min-h-9 items-center rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep"
                      onClick={() => void revoke(invite.id)}
                    >
                      Revoke
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
