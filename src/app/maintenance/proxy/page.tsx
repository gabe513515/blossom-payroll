"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";

type Desk = {
  actingAs: { name: string; employeeId: number; role: string; scopeNote: string; actorName: string } | null;
  current: { name: string; employeeId: number | null; role: string };
  targets: Array<{ grantId: number; employeeId: number; name: string; role: string; appRole: string; scopeNote: string }>;
  canManage: boolean;
  grants: Array<{
    id: number;
    actorEmployeeId: number;
    actorName: string;
    targetEmployeeId: number;
    targetName: string;
    targetRole: string;
    scopeNote: string;
    active: boolean;
  }>;
  employees: Array<{ id: number; name: string; role: string; appRole: string }>;
};

export default function ProxyDelegatesPage() {
  const access = useAccess();
  const [data, setData] = useState<Desk | null>(null);
  const [error, setError] = useState("");
  const [targetId, setTargetId] = useState("");
  const [actorEmployeeId, setActorEmployeeId] = useState("");
  const [targetEmployeeId, setTargetEmployeeId] = useState("");
  const [scopeNote, setScopeNote] = useState("Edit timesheets on their behalf.");
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await api<Desk>("/api/proxy");
    setData(result);
    setError("");
    if (!targetId && result.targets[0]) setTargetId(String(result.targets[0].employeeId));
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load proxy access."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.proxy?.targetEmployeeId]);

  async function become() {
    if (!targetId) return;
    setBusy(true);
    try {
      await api("/api/proxy/become", { method: "POST", body: JSON.stringify({ targetEmployeeId: Number(targetId) }) });
      window.location.href = "/maintenance";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not become that user.");
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    try {
      await api("/api/proxy/stop", { method: "POST" });
      window.location.href = "/maintenance/proxy";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not return to your account.");
      setBusy(false);
    }
  }

  async function saveGrant(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/proxy", {
        method: "POST",
        body: JSON.stringify({
          actorEmployeeId: Number(actorEmployeeId),
          targetEmployeeId: Number(targetEmployeeId),
          scopeNote,
          active: true,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the proxy grant.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleGrant(id: number, active: boolean) {
    setBusy(true);
    try {
      await api(`/api/proxy/grants/${id}`, { method: "PATCH", body: JSON.stringify({ active }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the proxy grant.");
    } finally {
      setBusy(false);
    }
  }

  const selected = data?.targets.find((target) => String(target.employeeId) === targetId) ?? null;

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Maintenance"
        title="Proxy and delegates"
        description="Become another user only when a company admin has granted that specific proxy. Timesheet manager stays one click away."
        actions={
          <Link href="/maintenance" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium">
            Timesheet manager
          </Link>
        }
      />
      <ErrorBanner message={error} />

      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Become another user</p>
        <h2 className="mt-1 font-display text-2xl text-pine-deep">
          {data?.actingAs ? `Acting as ${data.actingAs.name}` : `Acting as ${data?.current.name ?? access.name}`}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {data?.current.employeeId ? `Employee ID ${data.current.employeeId}` : "No staff record linked"} · {data?.current.role}
        </p>
        {data?.actingAs ? (
          <div className="mt-4 rounded-2xl bg-[#e7f1ff] px-4 py-3 text-sm">
            <p className="font-medium text-pine-deep">
              You are acting as {data.actingAs.name} ({data.actingAs.role}, employee ID {data.actingAs.employeeId}).
            </p>
            {data.actingAs.scopeNote ? <p className="mt-1 text-muted">{data.actingAs.scopeNote}</p> : null}
            <Button className="mt-3" variant="secondary" disabled={busy} onClick={() => void stop()}>
              Stop proxying / Return to my account
            </Button>
          </div>
        ) : data && data.targets.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-line bg-paper px-4 py-6">
            <p className="font-medium text-pine-deep">No proxy grants</p>
            <p className="mt-2 text-sm leading-6 text-muted">
              A company admin must grant proxy access before you can become another user. Until then, this list stays empty.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            <Field label="Users you are able to become">
              <select className={inputClass} value={targetId} onChange={(event) => setTargetId(event.target.value)}>
                {(data?.targets ?? []).map((target) => (
                  <option key={target.employeeId} value={target.employeeId}>
                    {target.name} · {target.role} · ID {target.employeeId}
                  </option>
                ))}
              </select>
            </Field>
            {selected?.scopeNote ? <p className="text-sm text-muted">{selected.scopeNote}</p> : null}
            <Button disabled={busy || !targetId} onClick={() => void become()}>
              Become
            </Button>
          </div>
        )}
      </section>

      {data?.canManage ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Company admin</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">Delegate permissions</h2>
          <p className="mt-2 text-sm text-muted">Choose who may proxy, which people they can become, and an optional scope note. Revoke a grant to remove it from their list immediately.</p>
          <form className="mt-4 grid gap-3" onSubmit={(event) => void saveGrant(event)}>
            <Field label="Who can proxy">
              <select className={inputClass} required value={actorEmployeeId} onChange={(event) => setActorEmployeeId(event.target.value)}>
                <option value="">Select a user</option>
                {data.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} · {employee.role}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Allowed to become">
              <select className={inputClass} required value={targetEmployeeId} onChange={(event) => setTargetEmployeeId(event.target.value)}>
                <option value="">Select a target user</option>
                {data.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} · {employee.role}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Scope or notes">
              <input className={inputClass} value={scopeNote} onChange={(event) => setScopeNote(event.target.value)} />
            </Field>
            <Button type="submit" disabled={busy}>
              Save grant
            </Button>
          </form>
          <ul className="mt-4 grid gap-2">
            {data.grants.map((grant) => (
              <li key={grant.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper px-3 py-3">
                <div>
                  <p className="font-medium">
                    {grant.actorName} can become {grant.targetName}
                  </p>
                  <p className="text-sm text-muted">
                    {grant.targetRole}
                    {grant.scopeNote ? ` · ${grant.scopeNote}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={grant.active ? "good" : "neutral"}>{grant.active ? "Active" : "Revoked"}</Badge>
                  <Button variant="secondary" disabled={busy} onClick={() => void toggleGrant(grant.id, !grant.active)}>
                    {grant.active ? "Revoke" : "Restore"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
