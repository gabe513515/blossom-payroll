"use client";

import { useEffect, useMemo, useState } from "react";
import { api, money } from "@/lib/api";
import { Badge, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

type Overview = {
  companies: number;
  users: number;
  employees: number;
  payrollRuns: number;
  subscriptions: { active: number; trial: number; free: number };
};

type CompanyRow = {
  id: number;
  name: string;
  industry: string;
  createdAt: string;
  ownerEmails: string[];
  userCount: number;
  employeeCount: number;
  payrollRunCount: number;
  planTier: string | null;
  planName: string;
  subscriptionStatus: string;
  subscriptionBucket: "active" | "trial" | "free";
};

type CompanyDetail = CompanyRow & {
  users: Array<{ email: string; name: string; role: string }>;
  departments: Array<{ name: string; employeeCount: number; roles: string[] }>;
  recentPayrollRuns: Array<{
    id: number;
    periodStart: string;
    periodEnd: string;
    status: string;
    payFrequency: string;
    grossTotal: number;
    netTotal: number;
    processedAt: string | null;
    paidAt: string | null;
  }>;
  billing: {
    planTier: string | null;
    planName: string;
    status: string;
    currentPeriodEnd: string | null;
  };
};

function bucketTone(bucket: CompanyRow["subscriptionBucket"]): "good" | "warn" | "neutral" {
  if (bucket === "active") return "good";
  if (bucket === "trial") return "warn";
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

  useEffect(() => {
    Promise.all([api<Overview>("/api/admin/overview"), api<{ companies: CompanyRow[] }>("/api/admin/companies")])
      .then(([stats, list]) => {
        setOverview(stats);
        setCompanies(list.companies);
        setError("");
      })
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
      .then((result) => setDetail(result.company))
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
      const haystack = [company.name, company.industry, company.planName, company.subscriptionStatus, ...company.ownerEmails]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [companies, planFilter, query, statusFilter]);

  const cards = overview
    ? [
        { label: "Companies", value: overview.companies },
        { label: "User accounts", value: overview.users },
        { label: "Employees", value: overview.employees },
        { label: "Payroll runs", value: overview.payrollRuns },
        { label: "Active plans", value: overview.subscriptions.active },
        { label: "Trial plans", value: overview.subscriptions.trial },
        { label: "Free plans", value: overview.subscriptions.free },
      ]
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Platform"
        title="Super Admin"
        description="Read-only view of every company on Blossom Payroll. Company workspaces stay isolated for regular users."
      />
      <ErrorBanner message={error} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <section key={card.label} className="rounded-3xl border border-line bg-white p-4 shadow-[0_8px_24px_rgba(13,63,143,0.06)]">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{card.label}</p>
            <p className="mt-2 font-display text-3xl text-pine-deep">{card.value}</p>
          </section>
        ))}
      </div>

      <section className="rounded-[2rem] border border-line bg-white p-4 sm:p-5">
        <div className="mb-4 grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <Field label="Search companies">
            <input
              className={inputClass}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, industry, owner email, or plan"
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
              <option value="trial">Trial</option>
              <option value="free">Free</option>
            </select>
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Industry</th>
                <th className="px-3 py-2 font-medium">Created</th>
                <th className="px-3 py-2 font-medium">Owners</th>
                <th className="px-3 py-2 font-medium">Users</th>
                <th className="px-3 py-2 font-medium">Employees</th>
                <th className="px-3 py-2 font-medium">Payroll runs</th>
                <th className="px-3 py-2 font-medium">Billing</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((company) => {
                const open = selectedId === company.id;
                return (
                  <tr key={company.id} className="border-t border-line">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        className="text-left font-medium text-pine-deep underline-offset-2 hover:underline"
                        onClick={() => setSelectedId(open ? null : company.id)}
                      >
                        {company.name}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-muted">{company.industry || "—"}</td>
                    <td className="px-3 py-3 text-muted">{company.createdAt || "—"}</td>
                    <td className="px-3 py-3 text-muted">{company.ownerEmails.join(", ") || "—"}</td>
                    <td className="px-3 py-3">{company.userCount}</td>
                    <td className="px-3 py-3">{company.employeeCount}</td>
                    <td className="px-3 py-3">{company.payrollRunCount}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{company.planName}</span>
                        <Badge tone={bucketTone(company.subscriptionBucket)}>{company.subscriptionStatus}</Badge>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 ? (
                <tr>
                  <td className="px-3 py-6 text-muted" colSpan={8}>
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
                <h3 className="font-display text-xl text-pine-deep">Billing</h3>
                <p className="mt-2 text-sm text-muted">
                  {detail.billing.planName} · {detail.billing.status}
                  {detail.billing.currentPeriodEnd ? ` · renews ${detail.billing.currentPeriodEnd.slice(0, 10)}` : ""}
                </p>
                <p className="mt-2 text-sm text-muted">{detail.employeeCount} employees</p>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Departments and roles</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {detail.departments.map((department) => (
                    <li key={department.name}>
                      <span className="font-medium text-ink">{department.name}</span>
                      <span className="text-muted">
                        {" "}
                        · {department.employeeCount} employees
                        {department.roles.length ? ` · ${department.roles.join(", ")}` : ""}
                      </span>
                    </li>
                  ))}
                  {detail.departments.length === 0 ? <li className="text-muted">No departments yet.</li> : null}
                </ul>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Users</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {detail.users.map((user) => (
                    <li key={`${user.role}-${user.email}-${user.name}`}>
                      <span className="font-medium text-ink">{user.name}</span>
                      <span className="text-muted">
                        {" "}
                        · {user.email || "no email"} · {user.role}
                      </span>
                    </li>
                  ))}
                  {detail.users.length === 0 ? <li className="text-muted">No users yet.</li> : null}
                </ul>
              </div>
              <div className="rounded-3xl bg-paper p-4">
                <h3 className="font-display text-xl text-pine-deep">Recent payroll runs</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {detail.recentPayrollRuns.map((run) => (
                    <li key={run.id}>
                      <span className="font-medium text-ink">
                        {run.periodStart} to {run.periodEnd}
                      </span>
                      <span className="text-muted">
                        {" "}
                        · {run.payFrequency} · {run.status} · {money(run.netTotal)} net
                      </span>
                    </li>
                  ))}
                  {detail.recentPayrollRuns.length === 0 ? <li className="text-muted">No payroll runs yet.</li> : null}
                </ul>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
