"use client";

import { useEffect, useState } from "react";
import { ManagerOnly, useAccess } from "@/components/AccessProvider";
import { Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import type { PartnerClientSummary, PartnerReferralRecord } from "@/lib/partner-portal";

export default function PartnerPortalPage() {
  const access = useAccess();
  if (!access.firm) return <ManagerOnly>{null}</ManagerOnly>;
  return <PartnerPortalDesk />;
}

function PartnerPortalDesk() {
  const [clients, setClients] = useState<PartnerClientSummary[]>([]);
  const [referrals, setReferrals] = useState<PartnerReferralRecord[]>([]);
  const [totals, setTotals] = useState({
    totalClients: 0,
    totalActiveEmployees: 0,
    totalPendingTimesheets: 0,
    averageCompliancePercent: 0,
  });
  const [clientName, setClientName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [employeeEstimate, setEmployeeEstimate] = useState("15");
  const [currentProvider, setCurrentProvider] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    try {
      const data = await api<{
        clients: PartnerClientSummary[];
        totals: typeof totals;
        referrals: PartnerReferralRecord[];
      }>("/api/partner/dashboard");
      setClients(data.clients);
      setTotals(data.totals);
      setReferrals(data.referrals);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Partner Portal.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function switchClient(companyId: number) {
    setBusy(true);
    try {
      await api("/api/firm/active", { method: "POST", body: JSON.stringify({ companyId }) });
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch client context.");
      setBusy(false);
    }
  }

  async function addReferral() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{
        clients: PartnerClientSummary[];
        totals: typeof totals;
        referrals: PartnerReferralRecord[];
      }>("/api/partner/dashboard", {
        method: "POST",
        body: JSON.stringify({
          clientName,
          contactEmail,
          employeeEstimate: Number(employeeEstimate) || 10,
          currentProvider,
          notes,
        }),
      });
      setClients(data.clients);
      setTotals(data.totals);
      setReferrals(data.referrals);
      setClientName("");
      setContactEmail("");
      setEmployeeEstimate("15");
      setCurrentProvider("");
      setNotes("");
      setNotice("Client referral added to your onboarding pipeline.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save referral.");
    } finally {
      setBusy(false);
    }
  }

  async function updateStage(referralId: number, stage: PartnerReferralRecord["stage"]) {
    setBusy(true);
    try {
      const data = await api<{
        clients: PartnerClientSummary[];
        totals: typeof totals;
        referrals: PartnerReferralRecord[];
      }>("/api/partner/dashboard", {
        method: "PATCH",
        body: JSON.stringify({ referralId, stage }),
      });
      setReferrals(data.referrals);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update referral stage.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Bookkeeper & CPA Partner Firm Portal"
        title="Multi-Client Payroll Command Center"
        description="Monitor every assigned client's next payroll date, pending timesheet approvals, and compliance readiness in one isolated firm workspace."
      />

      <ErrorBanner message={error} />
      {notice ? (
        <p className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Assigned Clients</p>
          <p className="mt-1 text-3xl font-bold text-pine-deep">{totals.totalClients}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Active Staff Managed</p>
          <p className="mt-1 text-3xl font-bold text-pine-deep">{totals.totalActiveEmployees}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Pending Timesheets</p>
          <p className="mt-1 text-3xl font-bold text-amber-700">{totals.totalPendingTimesheets}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Avg Readiness</p>
          <p className="mt-1 text-3xl font-bold text-emerald-700">{totals.averageCompliancePercent}%</p>
        </div>
      </div>

      <section className="mt-6 rounded-3xl border border-line bg-white p-6">
        <h2 className="font-display text-2xl text-pine-deep">Assigned Client Companies</h2>
        {clients.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No assigned client companies yet. Add a client from Clients or log a referral below.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="py-2 pr-3">Client</th>
                  <th className="px-2 py-2">Next Pay Date</th>
                  <th className="px-2 py-2 text-right">Active Staff</th>
                  <th className="px-2 py-2 text-right">Pending Timesheets</th>
                  <th className="px-2 py-2 text-right">Compliance %</th>
                  <th className="px-2 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((c) => (
                  <tr key={c.companyId}>
                    <td className="py-3 pr-3 font-semibold text-pine-deep">
                      {c.name}
                      <span className="block text-xs font-normal text-muted capitalize">{c.paySchedule}</span>
                    </td>
                    <td className="px-2 py-3 text-muted">{c.nextPayRunDate}</td>
                    <td className="px-2 py-3 text-right">{c.activeEmployees}</td>
                    <td className="px-2 py-3 text-right font-medium text-amber-800">{c.pendingTimesheetApprovals}</td>
                    <td className="px-2 py-3 text-right font-semibold text-emerald-700">
                      {c.complianceReadinessPercent}%
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Button onClick={() => switchClient(c.companyId)} disabled={busy}>
                        Open Client
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">Add Client Referral / Onboarding Track</h2>
          <div className="mt-4 grid gap-3">
            <Field label="Client Company Name">
              <input value={clientName} onChange={(e) => setClientName(e.target.value)} className={inputClass} placeholder="West Texas Electric LLC" />
            </Field>
            <Field label="Owner Contact Email">
              <input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className={inputClass} placeholder="owner@example.com" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Estimated Staff">
                <input type="number" min={1} value={employeeEstimate} onChange={(e) => setEmployeeEstimate(e.target.value)} className={inputClass} />
              </Field>
              <Field label="Current Setup">
                <input value={currentProvider} onChange={(e) => setCurrentProvider(e.target.value)} className={inputClass} placeholder="Legacy bureau / spreadsheets" />
              </Field>
            </div>
            <Field label="Onboarding Notes">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} placeholder="30-day parallel shadow payroll" />
            </Field>
            <Button onClick={addReferral} disabled={busy || !clientName.trim()}>
              Save Referral
            </Button>
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">Partner Onboarding Pipeline ({referrals.length})</h2>
          {referrals.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Track prospects moving from Invited → Onboarding → Parallel Run → Live.</p>
          ) : (
            <ul className="mt-4 grid gap-3">
              {referrals.map((r) => (
                <li key={r.id} className="rounded-2xl border border-line bg-paper p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-pine-deep">{r.clientName}</p>
                      <p className="text-xs text-muted">
                        ~{r.employeeEstimate} staff · {r.contactEmail || "No email"}
                      </p>
                    </div>
                    <select
                      value={r.stage}
                      disabled={busy}
                      onChange={(e) => updateStage(r.id, e.target.value as PartnerReferralRecord["stage"])}
                      className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs font-medium text-pine-deep"
                    >
                      <option value="invited">Invited</option>
                      <option value="onboarding">Onboarding</option>
                      <option value="parallel_run">Parallel Run</option>
                      <option value="live">Live</option>
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
