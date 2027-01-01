"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

type Worksite = {
  id: number;
  name: string;
  address: string;
  locationCode?: string;
  stateCode?: string;
  minimumWage?: number | null;
};

type Department = {
  id: number;
  name: string;
  color: string;
  costCenterCode?: string;
  description?: string;
};

type LaborCostResponse = {
  runId: number | null;
  byLocationAndDepartment: Array<{
    location: string;
    locationCode: string;
    department: string;
    costCenterCode: string;
    headcount: number;
    regularHours: number;
    overtimeHours: number;
    cashTips: number;
    chargedTips: number;
    tipMakeupPay: number;
    grossWages: number;
    employerTaxes: number;
    totalLaborCost: number;
  }>;
  totals: {
    headcount: number;
    grossWages: number;
    employerTaxes: number;
    cashTips: number;
    chargedTips: number;
    tipMakeupPay: number;
    totalLaborCost: number;
  };
};

const money = (n: number) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function LocationsTipCreditPanel() {
  const [tab, setTab] = useState<"labor" | "locations" | "departments">("labor");
  const [worksites, setWorksites] = useState<Worksite[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [labor, setLabor] = useState<LaborCostResponse | null>(null);
  const [locName, setLocName] = useState("");
  const [locCode, setLocCode] = useState("");
  const [locState, setLocState] = useState("TX");
  const [locMinWage, setLocMinWage] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [ws, depts, lc] = await Promise.all([
        api<{ worksites: Worksite[] }>("/api/worksites"),
        api<{ departments: Department[] }>("/api/departments"),
        api<LaborCostResponse>("/api/payroll/labor-cost"),
      ]);
      setWorksites(ws.worksites ?? []);
      setDepartments(depts.departments ?? []);
      setLabor(lc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load locations and labor cost data.");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function addLocation() {
    if (!locName.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/worksites", {
        method: "POST",
        body: JSON.stringify({
          name: locName.trim(),
          locationCode: locCode.trim(),
          stateCode: locState.trim().toUpperCase(),
          minimumWage: locMinWage.trim() ? Number(locMinWage) : null,
        }),
      });
      setLocName("");
      setLocCode("");
      setLocMinWage("");
      setMessage("Work location added.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add location.");
    } finally {
      setBusy(false);
    }
  }

  async function addDepartment() {
    if (!deptName.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/departments", {
        method: "POST",
        body: JSON.stringify({
          name: deptName.trim(),
          costCenterCode: deptCode.trim(),
        }),
      });
      setDeptName("");
      setDeptCode("");
      setMessage("Department cost center added.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add department.");
    } finally {
      setBusy(false);
    }
  }

  const inputCls = "min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-sm text-pine-deep";

  return (
    <section id="locations-cost-centers" className="rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-pine">Multi-Location &amp; Tip Credit</p>
          <h2 className="mt-0.5 font-display text-xl text-pine-deep sm:text-2xl">
            Locations, Department Cost Centers &amp; Labor Cost
          </h2>
          <p className="mt-1 text-sm text-muted">
            Track work locations, department cost centers, cash and charged tips, automatic FLSA/state tip-credit minimum wage makeup pay, and labor cost broken out by location and department.
          </p>
        </div>
        <a
          href="/api/payroll/labor-cost?format=csv"
          className="inline-flex min-h-10 items-center justify-center rounded-2xl border border-line bg-paper px-4 text-xs font-semibold text-pine-deep hover:bg-blue-50"
        >
          Download Labor Cost CSV
        </a>
      </div>

      <ErrorBanner message={error} />
      {message ? (
        <div className="mt-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          {message}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {(
          [
            ["labor", "Labor Cost & Tip Credit"],
            ["locations", `Work Locations (${worksites.length})`],
            ["departments", `Cost Centers (${departments.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === key ? "bg-pine text-white" : "border border-line bg-paper text-pine-deep hover:bg-blue-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "labor" ? (
        <div className="mt-4">
          {labor && labor.totals.headcount > 0 ? (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl bg-paper p-3.5">
                  <p className="text-xs text-muted">Total Labor Cost</p>
                  <p className="mt-1 text-lg font-semibold text-pine-deep">{money(labor.totals.totalLaborCost)}</p>
                </div>
                <div className="rounded-2xl bg-paper p-3.5">
                  <p className="text-xs text-muted">Cash + Charged Tips</p>
                  <p className="mt-1 text-lg font-semibold text-pine-deep">
                    {money(labor.totals.cashTips + labor.totals.chargedTips)}
                  </p>
                  <p className="text-[11px] text-muted">
                    Cash {money(labor.totals.cashTips)} · Charged {money(labor.totals.chargedTips)}
                  </p>
                </div>
                <div className="rounded-2xl bg-paper p-3.5">
                  <p className="text-xs text-muted">Tip-Credit Makeup Pay</p>
                  <p className="mt-1 text-lg font-semibold text-pine-deep">{money(labor.totals.tipMakeupPay)}</p>
                </div>
                <div className="rounded-2xl bg-paper p-3.5">
                  <p className="text-xs text-muted">Employer Taxes</p>
                  <p className="mt-1 text-lg font-semibold text-pine-deep">{money(labor.totals.employerTaxes)}</p>
                </div>
              </div>

              <div className="mt-4 grid gap-2">
                {labor.byLocationAndDepartment.map((row) => (
                  <div
                    key={`${row.location}::${row.department}`}
                    className="flex flex-col gap-1.5 rounded-2xl border border-line/80 bg-paper p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-pine-deep">
                        {row.location}
                        {row.locationCode ? ` (${row.locationCode})` : ""} · {row.department}
                        {row.costCenterCode ? ` [${row.costCenterCode}]` : ""}
                      </p>
                      <p className="text-xs text-muted">
                        {row.headcount} worker{row.headcount === 1 ? "" : "s"} · Gross {money(row.grossWages)} · ER Taxes {money(row.employerTaxes)} · Cash Tips {money(row.cashTips)} · Charged Tips {money(row.chargedTips)} · Tip Makeup {money(row.tipMakeupPay)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-pine-deep">{money(row.totalLaborCost)}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="rounded-2xl bg-paper p-4 text-sm text-muted">
              Run your first payroll to view labor cost broken out by work location and department cost center.
            </p>
          )}
        </div>
      ) : null}

      {tab === "locations" ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input className={inputCls} placeholder="Location name (e.g. Midland West)" value={locName} onChange={(e) => setLocName(e.target.value)} />
            <input className={inputCls} placeholder="Location code (e.g. LOC-01)" value={locCode} onChange={(e) => setLocCode(e.target.value)} />
            <input className={inputCls} placeholder="State (e.g. TX)" maxLength={2} value={locState} onChange={(e) => setLocState(e.target.value.toUpperCase())} />
            <input className={inputCls} type="number" step="0.01" placeholder="Local min wage (optional)" value={locMinWage} onChange={(e) => setLocMinWage(e.target.value)} />
          </div>
          <Button onClick={() => void addLocation()} disabled={busy || !locName.trim()}>
            Add Work Location
          </Button>
          <div className="grid gap-2">
            {worksites.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 bg-paper px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-pine-deep">
                    {w.name} {w.locationCode ? <span className="text-xs text-pine">({w.locationCode})</span> : null}
                  </p>
                  <p className="text-xs text-muted">
                    {w.stateCode || "Company State"}
                    {w.minimumWage ? ` · Min wage $${Number(w.minimumWage).toFixed(2)}/hr` : ""}
                    {w.address ? ` · ${w.address}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "departments" ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input className={inputCls} placeholder="Department name (e.g. Kitchen / BOH)" value={deptName} onChange={(e) => setDeptName(e.target.value)} />
            <input className={inputCls} placeholder="Cost center code (e.g. CC-200)" value={deptCode} onChange={(e) => setDeptCode(e.target.value)} />
          </div>
          <Button onClick={() => void addDepartment()} disabled={busy || !deptName.trim()}>
            Add Department Cost Center
          </Button>
          <div className="grid gap-2">
            {departments.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/80 bg-paper px-4 py-3 text-sm">
                <p className="font-semibold text-pine-deep">{d.name}</p>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-pine">
                  {d.costCenterCode || "No code"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
