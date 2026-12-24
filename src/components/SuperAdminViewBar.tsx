"use client";

import { Building2, Globe, Shield, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { api } from "@/lib/api";

type AdminViewMode = "admin" | "manager" | "employee" | "public";

type ViewModePayload = {
  mode: AdminViewMode;
  companyId: number | null;
  employeeId: number | null;
  resolvedCompanyId: number | null;
  resolvedCompanyName: string;
  resolvedEmployeeId: number | null;
  resolvedEmployeeName: string;
  companies: Array<{ id: number; name: string }>;
  employees: Array<{ id: number; name: string; role: string; status: string }>;
};

async function applyAdminView(body: {
  mode: AdminViewMode;
  companyId?: number | null;
  employeeId?: number | null;
}): Promise<{ redirectTo: string }> {
  return api<{ ok: boolean; redirectTo: string }>("/api/admin/view-mode", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function SuperAdminHeaderSwitcher() {
  const [busyMode, setBusyMode] = useState<AdminViewMode | null>(null);
  const [error, setError] = useState("");

  async function switchTo(mode: AdminViewMode) {
    setBusyMode(mode);
    setError("");
    try {
      const result = await applyAdminView({ mode });
      window.location.href = result.redirectTo;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch view.");
      setBusyMode(null);
    }
  }

  return (
    <div className="w-full border-t border-line/70 bg-paper/70">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2 sm:px-6">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Switch view</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void switchTo("manager")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep transition hover:border-pine hover:bg-[#e7f1ff] disabled:opacity-60"
          >
            <Building2 size={14} />
            {busyMode === "manager" ? "Opening..." : "Manager Portal"}
          </button>
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void switchTo("employee")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep transition hover:border-pine hover:bg-[#e7f1ff] disabled:opacity-60"
          >
            <UserCheck size={14} />
            {busyMode === "employee" ? "Opening..." : "Employee Portal"}
          </button>
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void switchTo("public")}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-pine-deep transition hover:border-pine hover:bg-[#e7f1ff] disabled:opacity-60"
          >
            <Globe size={14} />
            {busyMode === "public" ? "Opening..." : "Public Site"}
          </button>
        </div>
        {error ? <span className="text-xs text-red-700">{error}</span> : null}
      </div>
    </div>
  );
}

export function SuperAdminViewBar() {
  const access = useAccess();
  const mode = access.adminViewMode ?? "admin";
  const [info, setInfo] = useState<ViewModePayload | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!access.superAdmin || mode === "admin") return;
    if (mode === "public") {
      setInfo(null);
      return;
    }
    let cancelled = false;
    api<ViewModePayload>("/api/admin/view-mode")
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [access.superAdmin, mode, access.companyId, access.employeeId]);

  if (!access.superAdmin || mode === "admin") return null;

  async function switchMode(nextMode: AdminViewMode) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await applyAdminView({
        mode: nextMode,
        ...(nextMode === "manager" || nextMode === "employee"
          ? { companyId: info?.resolvedCompanyId ?? access.companyId ?? undefined }
          : {}),
      });
      window.location.href = result.redirectTo;
    } catch {
      setBusy(false);
    }
  }

  async function changeCompany(nextCompanyId: number) {
    if (busy || !Number.isFinite(nextCompanyId)) return;
    setBusy(true);
    try {
      await applyAdminView({
        mode,
        companyId: nextCompanyId,
        employeeId: null,
      });
      window.location.reload();
    } catch {
      setBusy(false);
    }
  }

  async function changeEmployee(nextEmployeeId: number) {
    if (busy || !Number.isFinite(nextEmployeeId)) return;
    setBusy(true);
    try {
      await applyAdminView({
        mode: "employee",
        companyId: info?.resolvedCompanyId ?? access.companyId ?? undefined,
        employeeId: nextEmployeeId,
      });
      window.location.reload();
    } catch {
      setBusy(false);
    }
  }

  const modeLabel =
    mode === "manager"
      ? "Manager Portal"
      : mode === "employee"
        ? "Employee Portal"
        : "Public Site";

  const pillClass = (active: boolean) =>
    `inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition disabled:opacity-60 ${
      active
        ? "bg-white text-pine-deep"
        : "border border-white/25 text-white/90 hover:bg-white/15"
    }`;

  return (
    <div
      data-super-admin-view-bar
      className="sticky top-0 z-50 w-full max-w-full overflow-x-clip border-b border-white/15 bg-pine-deep text-white"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium tracking-wide text-white">
            <Shield size={12} />
            Super Admin preview: {modeLabel}
          </span>

          {(mode === "manager" || mode === "employee") && info && info.companies.length > 0 ? (
            <label className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-white/80">
              <span className="sr-only">Company</span>
              <select
                aria-label="Preview company"
                disabled={busy}
                value={info.resolvedCompanyId ?? ""}
                onChange={(event) => void changeCompany(Number(event.target.value))}
                className="min-h-8 max-w-[180px] truncate rounded-full border border-white/25 bg-white/10 px-2.5 text-xs text-white focus:outline-none sm:max-w-[220px]"
              >
                {info.companies.map((company) => (
                  <option key={company.id} value={company.id} className="text-ink">
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {mode === "employee" && info && info.employees.length > 0 ? (
            <label className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-white/80">
              <span className="sr-only">Employee</span>
              <select
                aria-label="Preview employee"
                disabled={busy}
                value={info.resolvedEmployeeId ?? ""}
                onChange={(event) => void changeEmployee(Number(event.target.value))}
                className="min-h-8 max-w-[180px] truncate rounded-full border border-white/25 bg-white/10 px-2.5 text-xs text-white focus:outline-none sm:max-w-[220px]"
              >
                {info.employees.map((employee) => (
                  <option key={employee.id} value={employee.id} className="text-ink">
                    {employee.name} ({employee.role})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void switchMode("admin")}
            className={pillClass(false)}
          >
            <Shield size={12} />
            Super Admin
          </button>
          <button
            type="button"
            disabled={busy || mode === "manager"}
            onClick={() => void switchMode("manager")}
            className={pillClass(mode === "manager")}
          >
            <Building2 size={12} />
            Manager
          </button>
          <button
            type="button"
            disabled={busy || mode === "employee"}
            onClick={() => void switchMode("employee")}
            className={pillClass(mode === "employee")}
          >
            <UserCheck size={12} />
            Employee
          </button>
          <button
            type="button"
            disabled={busy || mode === "public"}
            onClick={() => void switchMode("public")}
            className={pillClass(mode === "public")}
          >
            <Globe size={12} />
            Public Site
          </button>
        </div>
      </div>
    </div>
  );
}
