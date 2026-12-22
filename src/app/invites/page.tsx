"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ManagerOnly, canRunPayroll, useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

type Invite = { id: number; email: string; role: string; accepted_at: string | null };
type PendingAccount = { email: string; name: string };

export default function InvitesPage() {
  const access = useAccess();
  if (!canRunPayroll(access)) return <ManagerOnly>{null}</ManagerOnly>;
  return <InvitesDesk />;
}

function InvitesDesk() {
  const access = useAccess();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [pending, setPending] = useState<PendingAccount[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("employee");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await api<{ invites: Invite[] }>("/api/invites");
      const waiting = await api<{ accounts: PendingAccount[] }>("/api/auth/accounts");
      setInvites(result.invites);
      setPending(waiting.accounts);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load invites.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function sendInvite() {
    setSaving(true);
    try {
      await api("/api/invites", { method: "POST", body: JSON.stringify({ email, role }) });
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the invite.");
    } finally {
      setSaving(false);
    }
  }

  const latest = invites.find((invite) => !invite.accepted_at) ?? invites[0];

  return (
    <div>
      <PageHeader
        eyebrow={access.companyName}
        title="Branded invites"
        description="Invite someone to sign in with email and password, or with Google. A new password account for an email already on this company stays closed until you confirm it. The company keeps ownership."
      />
      <ErrorBanner message={error} />
      {latest ? (
        <section className="mb-4 overflow-hidden rounded-[2rem] border border-line bg-white">
          <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#e2558a)]" />
          <div className="p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll Services</p>
            <h2 className="mt-2 font-display text-3xl text-pine-deep">You are invited to {access.companyName}</h2>
            <p className="mt-3 text-sm leading-6 text-muted">
              Sign in with email and password, or with Google, using {latest.email}. After the company confirms a new password account, that email opens your {latest.role === "admin" ? "company admin" : latest.role} access.
              {latest.role === "admin"
                ? " You keep ownership of the company. Blossom Payroll Services stays linked as the payroll specialist."
                : " Your company records stay separate from every other company."}
            </p>
          </div>
        </section>
      ) : null}
      <form
        className="mb-4 grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void sendInvite();
        }}
      >
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Access">
          <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="admin">Company admin</option>
            <option value="manager">Manager</option>
            <option value="employee">Employee</option>
          </select>
        </Field>
        <Button type="submit" disabled={saving}>
          Save invite
        </Button>
      </form>
      {pending.length > 0 ? (
        <section className="mb-4 grid gap-2">
          <h2 className="font-display text-2xl text-pine-deep">Accounts waiting for confirmation</h2>
          <p className="text-sm leading-6 text-muted">
            Confirm a password account only when you know this person created it. Confirmation opens the company records for that email.
          </p>
          {pending.map((account) => (
            <article key={account.email} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
              <div>
                <p className="font-medium">{account.name}</p>
                <p className="text-xs text-muted">{account.email}</p>
              </div>
              <Button
                type="button"
                disabled={saving}
                onClick={() => {
                  setSaving(true);
                  void api("/api/auth/accounts", { method: "POST", body: JSON.stringify({ email: account.email }) })
                    .then(() => load())
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not confirm that account."))
                    .finally(() => setSaving(false));
                }}
              >
                Confirm
              </Button>
            </article>
          ))}
        </section>
      ) : null}
      <div className="grid gap-2">
        {invites.map((invite) => (
          <article key={invite.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3">
            <div>
              <p className="font-medium">{invite.email}</p>
              <p className="text-xs text-muted">{invite.role === "admin" ? "Company admin" : invite.role}</p>
            </div>
            <Badge tone={invite.accepted_at ? "good" : "warn"}>{invite.accepted_at ? "Accepted" : "Waiting for sign-in"}</Badge>
          </article>
        ))}
      </div>
    </div>
  );
}
