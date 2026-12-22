"use client";

import { useEffect, useMemo, useState } from "react";
import { api, money } from "@/lib/api";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

type Overview = {
  companies: number;
  employees: number;
  payrollRuns: number;
  estimatedMrr: number;
  subscriptions: { active: number; trial: number; pastDue: number; canceled: number; free: number };
  plans: { starter: number; growth: number; scale: number; free: number };
};

type CompanyRow = {
  id: number;
  name: string;
  industry: string;
  industryLabel: string;
  createdAt: string;
  ownerName: string;
  ownerEmail: string;
  ownerEmails: string[];
  userCount: number;
  employeeCount: number;
  payrollRunCount: number;
  planTier: string | null;
  planName: string;
  subscriptionStatus: string;
  subscriptionLabel: string;
  subscriptionBucket: "active" | "trial" | "past_due" | "canceled" | "free";
  monthlyPrice: number | null;
  customMonthlyPrice: number | null;
  customPricingNote: string;
};

type CompanyDetail = CompanyRow & {
  paySchedule: string;
  users: Array<{ email: string; name: string; role: string; verified: boolean }>;
  rolesCount: number;
  lastPayrollRunAt: string | null;
  billing: {
    planTier: string | null;
    planName: string;
    status: string;
    statusLabel: string;
    currentPeriodEnd: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    billingEmail: string;
    monthlyPrice: number | null;
    customMonthlyPrice: number | null;
    customPricingNote: string;
  };
};

type TerminationResult = {
  companyName: string;
  ownerEmails: string[];
  emailSent: boolean;
  emails: Array<{ to: string; subject: string; body: string; status: string; detail: string }>;
};

function bucketTone(bucket: CompanyRow["subscriptionBucket"]): "good" | "warn" | "bad" | "neutral" {
  if (bucket === "active") return "good";
  if (bucket === "trial" || bucket === "past_due") return "warn";
  if (bucket === "canceled") return "bad";
  return "neutral";
}

export function AdminDashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [priceDraft, setPriceDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [pricingBusy, setPricingBusy] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [removeReason, setRemoveReason] = useState("");
  const [removeBusy, setRemoveBusy] = useState(false);
  const [termination, setTermination] = useState<TerminationResult | null>(null);

  async function loadLists() {
    const [stats, list] = await Promise.all([
      api<Overview>("/api/admin/overview"),
      api<{ companies: CompanyRow[] }>("/api/admin/companies"),
    ]);
    setOverview(stats);
    setCompanies(list.companies);
  }

  useEffect(() => {
    loadLists()
      .then(() => setError(""))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : "Could not load the platform overview.";
        if (message === "unauthorized") {
          window.location.replace("/signin");
          return;
        }
        if (message === "Forbidden.") {
          window.location.replace("/");
          return;
        }
        setError(message);
      });
  }, []);

  useEffect(() => {
    if (selectedId == null) {
      setDetail(null);
      return;
    }
    setDetailError("");
    api<{ company: CompanyDetail }>(`/api/admin/companies/${selectedId}`)
      .then((result) => {
        setDetail(result.company);
        setPriceDraft(result.company.billing.customMonthlyPrice == null ? "" : String(result.company.billing.customMonthlyPrice));
        setNoteDraft(result.company.billing.customPricingNote);
      })
      .catch((err: unknown) => {
        setDetail(null);
        setDetailError(err instanceof Error ? err.message : "Could not load that company.");
      });
  }, [selectedId]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return companies.filter((company) => {
      if (planFilter !== "all" && (company.planTier ?? "free") !== planFilter) return false;
      if (statusFilter !== "all" && company.subscriptionBucket !== statusFilter) return false;
      if (!needle) return true;
      const haystack = [
        company.name,
        company.industryLabel,
        company.planName,
        company.subscriptionLabel,
        company.ownerName,
        company.ownerEmail,
        ...company.ownerEmails,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [companies, planFilter, query, statusFilter]);

  async function savePricing(clear: boolean) {
    if (selectedId == null) return;
    setPricingBusy(true);
    setDetailError("");
    try {
      const result = await api<{ company: CompanyDetail }>(`/api/admin/companies/${selectedId}/pricing`, {
        method: "PATCH",
        body: JSON.stringify({
          customMonthlyPrice: clear || priceDraft.trim() === "" ? null : Number(priceDraft),
          customPricingNote: clear ? "" : noteDraft,
        }),
      });
      setDetail(result.company);
      setPriceDraft(result.company.billing.customMonthlyPrice == null ? "" : String(result.company.billing.customMonthlyPrice));
      setNoteDraft(result.company.billing.customPricingNote);
      await loadLists();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not save custom pricing.");
    } finally {
      setPricingBusy(false);
    }
  }

  async function removeCompany() {
    if (selectedId == null || !detail) return;
    setRemoveBusy(true);
    setDetailError("");
    try {
      const result = await api<TerminationResult>(`/api/admin/companies/${selectedId}`, {
        method: "DELETE",
        body: JSON.stringify({ confirmName, reason: removeReason }),
      });
      setTermination(result);
      setRemoveOpen(false);
      setSelectedId(null);
      setConfirmName("");
      setRemoveReason("");
      await loadLists();
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not remove that company.");
    } finally {
      setRemoveBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Platform owner"
        title="Companies and billing"
        description="See every company signed up for Blossom Payroll, including subscription status, billing details, and account activity."
      />
      <ErrorBanner message={error} />
      {termination ? (
        <section className="mb-5 rounded-[2rem] border border-line bg-white p-4 sm:p-5">
          <h2 className="font-display text-2xl text-pine-deep">{termination.companyName} was removed</h2>
          <p className="mt-2 text-sm text-muted">
            {termination.emailSent
              ? "The service termination email was sent to the company admin."
              : "The company was removed. Review the termination notice below if email is not configured yet."}
          </p>
          {termination.emails.map((email) => (
            <div key={email.to} className="mt-3 rounded-3xl bg-paper p-4 text-sm">
              <p className="font-medium text-ink">
                {email.to} · {email.status}
              </p>
              <p className="mt-1 text-muted">{email.detail}</p>
              <p className="mt-2 font-medium text-ink">{email.subject}</p>
              <pre className="mt-2 whitespace-pre-wrap text-muted">{email.body}</pre>
            </div>
          ))}
          <button type="button" className="mt-3 text-sm text-pine" onClick={() => setTermination(null)}>
            Dismiss
          </button>
        </section>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Total companies signed up" value={overview ? String(overview.companies) : "—"} />
        <KpiCard
          label="Active paid subscriptions"
          value={overview ? String(overview.subscriptions.active) : "—"}
          detail={
            overview
              ? `${overview.subscriptions.trial} trial · ${overview.subscriptions.free} free · ${overview.subscriptions.pastDue} past due`
              : ""
          }
        />
        <KpiCard
          label="Estimated MRR"
          value={overview ? money(overview.estimatedMrr) : "—"}
          detail={
            overview
              ? `Starter ${overview.plans.starter} · Growth ${overview.plans.growth} · Scale ${overview.plans.scale} · Free ${overview.plans.free}`
              : ""
          }
        />
        <KpiCard
          label="Employees and payroll runs"
          value={overview ? `${overview.employees} employees` : "—"}
          detail={overview ? `${overview.payrollRuns} payroll runs across the platform` : ""}
        />
      </div>

      <section className="rounded-[2rem] border border-line bg-white p-4 sm:p-5">
        <div className="mb-4 grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <Field label="Search companies">
            <input
              className={inputClass}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, industry, owner, or plan"
            />
          </Field>
          <Field label="Plan">
            <select className={inputClass} value={planFilter} onChange={(event) => setPlanFilter(event.target.value)}>
              <option value="all">All plans</option>
              <option value="starter">Starter</option>
              <option value="growth">Growth</option>
              <option value="scale">Scale</option>
              <option value="free">Free</option>
            </select>
          </Field>
          <Field label="Status">
            <select className={inputClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="trial">Trialing</option>
              <option value="past_due">Past Due</option>
              <option value="canceled">Canceled</option>
              <option value="free">Free</option>
            </select>
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Owner / admin</th>
                <th className="px-3 py-2 font-medium">Plan and billing</th>
                <th className="px-3 py-2 font-medium">Signed up</th>
                <th className="px-3 py-2 font-medium">Employees</th>
                <th className="px-3 py-2 font-medium">Users</th>
                <th className="px-3 py-2 font-medium">Payroll runs</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((company) => {
                const open = selectedId === company.id;
                return (
                  <tr
                    key={company.id}
                    className={`cursor-pointer border-t border-line ${open ? "bg-paper" : "hover:bg-paper/70"}`}
                    onClick={() => setSelectedId(open ? null : company.id)}
                  >
                    <td className="px-3 py-3">
                      <p className="font-medium text-pine-deep">{company.name}</p>
                      <p className="text-muted">{company.industryLabel || "—"}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p>{company.ownerName || "—"}</p>
                      <p className="text-muted">{company.ownerEmail || "—"}</p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{company.planName}</span>
                        <Badge tone={bucketTone(company.subscriptionBucket)}>{company.subscriptionLabel}</Badge>
                      </div>
                      <p className="mt-1 text-muted">
                        {company.monthlyPrice == null ? "No monthly price" : `${money(company.monthlyPrice)} / month`}
                        {company.customMonthlyPrice != null ? " · custom" : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-muted">{company.createdAt || "—"}</td>
                    <td className="px-3 py-3">{company.employeeCount}</td>
                    <td className="px-3 py-3">{company.userCount}</td>
                    <td className="px-3 py-3">{company.payrollRunCount}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-muted" colSpan={7}>
                    No companies match that search.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {selectedId != null ? (
        <section className="mt-5 rounded-[2rem] border border-line bg-white p-4 sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Company detail</p>
              <h2 className="mt-1 font-display text-3xl text-pine-deep">{detail?.name ?? "Loading company…"}</h2>
            </div>
            <button
              type="button"
              className="min-h-11 rounded-full border border-line px-4 text-sm"
              onClick={() => setSelectedId(null)}
            >
              Close
            </button>
          </div>
          <ErrorBanner message={detailError} />
          {detail ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Company profile</h3>
                <dl className="mt-3 grid gap-2 text-sm">
                  <DetailItem label="Name" value={detail.name} />
                  <DetailItem label="Industry" value={detail.industryLabel || "Not set"} />
                  <DetailItem label="Pay schedule" value={detail.paySchedule} />
                  <DetailItem label="Signed up" value={detail.createdAt || "—"} />
                </dl>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Subscription and billing</h3>
                <dl className="mt-3 grid gap-2 text-sm">
                  <DetailItem label="Plan" value={detail.billing.planName} />
                  <DetailItem label="Status" value={detail.billing.statusLabel} />
                  <DetailItem
                    label="Monthly price"
                    value={detail.billing.monthlyPrice == null ? "Not set" : `${money(detail.billing.monthlyPrice)} / month`}
                  />
                  <DetailItem label="Billing email" value={detail.billing.billingEmail || "—"} />
                  <DetailItem
                    label="Current period / trial"
                    value={detail.billing.currentPeriodEnd ? detail.billing.currentPeriodEnd.slice(0, 10) : "—"}
                  />
                  <DetailItem label="Stripe customer" value={detail.billing.stripeCustomerId || "—"} />
                  <DetailItem label="Stripe subscription" value={detail.billing.stripeSubscriptionId || "—"} />
                </dl>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Custom monthly price</h3>
                <p className="mt-2 text-sm text-muted">
                  Only Super Admin can set this. The company billing page and Stripe Checkout use this price when it is saved.
                </p>
                <div className="mt-3 grid gap-3">
                  <Field label="Custom monthly price (USD)">
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      value={priceDraft}
                      onChange={(event) => setPriceDraft(event.target.value)}
                      placeholder="Leave blank to use the plan price"
                    />
                  </Field>
                  <Field label="Pricing note">
                    <input
                      className={inputClass}
                      value={noteDraft}
                      onChange={(event) => setNoteDraft(event.target.value)}
                      placeholder="Optional note for this company"
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => void savePricing(false)} disabled={pricingBusy}>
                      {pricingBusy ? "Saving…" : "Save custom price"}
                    </Button>
                    <Button variant="secondary" onClick={() => void savePricing(true)} disabled={pricingBusy}>
                      Clear custom price
                    </Button>
                  </div>
                </div>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Activity summary</h3>
                <dl className="mt-3 grid gap-2 text-sm">
                  <DetailItem label="Employees" value={String(detail.employeeCount)} />
                  <DetailItem label="Roles" value={String(detail.rolesCount)} />
                  <DetailItem label="Payroll runs" value={String(detail.payrollRunCount)} />
                  <DetailItem
                    label="Last payroll run"
                    value={detail.lastPayrollRunAt ? detail.lastPayrollRunAt.slice(0, 10) : "No payroll runs yet"}
                  />
                </dl>
              </div>
              <div className="rounded-3xl bg-paper p-4 lg:col-span-2">
                <h3 className="font-display text-xl text-pine-deep">Company admins and users</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {detail.users.map((user) => (
                    <li key={`${user.role}-${user.email}-${user.name}`}>
                      <span className="font-medium text-ink">{user.name}</span>
                      <span className="text-muted">
                        {" "}
                        · {user.email || "no email"} · {user.role} · {user.verified ? "verified" : "unconfirmed"}
                      </span>
                    </li>
                  ))}
                  {detail.users.length === 0 ? <li className="text-muted">No users yet.</li> : null}
                </ul>
              </div>
              <div className="rounded-3xl border border-[#efc8c3] bg-[#fdf2f0] p-4 lg:col-span-2">
                <h3 className="font-display text-xl text-alert">Remove company</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  This ends Blossom Payroll service for {detail.name}, keeps payroll records for 90 days so they can be exported, and emails the company admin.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`/api/admin/companies/${detail.id}/export`}>
                    <Button variant="secondary">Export records</Button>
                  </a>
                  <Button variant="danger" onClick={() => setRemoveOpen(true)}>
                    Remove company
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {removeOpen && detail ? (
        <Modal title={`Remove ${detail.name}?`} onClose={() => setRemoveOpen(false)}>
          <p className="text-sm leading-6 text-muted">
            Type <strong>{detail.name}</strong> to confirm. Export payroll records first if the company needs a copy. Records stay retained for 90 days. A service termination email will be prepared for{" "}
            {detail.ownerEmail || "the company admin"}.
          </p>
          <div className="mt-4 grid gap-3">
            <Field label="Company name">
              <input className={inputClass} value={confirmName} onChange={(event) => setConfirmName(event.target.value)} />
            </Field>
            <Field label="Termination note (optional)">
              <input className={inputClass} value={removeReason} onChange={(event) => setRemoveReason(event.target.value)} />
            </Field>
            <Button
              variant="danger"
              disabled={removeBusy || confirmName.trim() !== detail.name}
              onClick={() => void removeCompany()}
            >
              {removeBusy ? "Removing…" : "Confirm removal"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function KpiCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4 shadow-[0_8px_24px_rgba(13,63,143,0.06)]">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
      {detail ? <p className="mt-2 text-sm text-muted">{detail}</p> : null}
    </section>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-[0.12em] text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}
