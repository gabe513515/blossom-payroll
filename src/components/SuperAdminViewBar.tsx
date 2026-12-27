"use client";

import { Building2, Check, ChevronDown, Globe, Shield, UserCheck } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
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

const VIEW_OPTIONS: Array<{ mode: AdminViewMode; label: string; icon: typeof Shield }> = [
  { mode: "admin", label: "Super Admin", icon: Shield },
  { mode: "manager", label: "Manager Portal", icon: Building2 },
  { mode: "employee", label: "Employee Portal", icon: UserCheck },
  { mode: "public", label: "Public Site", icon: Globe },
];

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

function modeShort(mode: AdminViewMode) {
  if (mode === "manager") return "Manager";
  if (mode === "employee") return "Employee";
  if (mode === "public") return "Public Site";
  return "";
}

function SuperAdminDropdown({
  tone,
  align = "right",
}: {
  tone: "light" | "dark" | "navy";
  align?: "left" | "right";
}) {
  const access = useAccess();
  const mode: AdminViewMode = access.superAdmin ? (access.adminViewMode ?? "admin") : "admin";
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<ViewModePayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!access.superAdmin) return;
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

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (target && rootRef.current && !rootRef.current.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!access.superAdmin) return null;

  async function switchMode(nextMode: AdminViewMode) {
    if (busy) return;
    if (nextMode === mode) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await applyAdminView({
        mode: nextMode,
        ...(nextMode === "manager" || nextMode === "employee"
          ? { companyId: info?.resolvedCompanyId ?? access.companyId ?? undefined }
          : {}),
      });
      window.location.href = result.redirectTo;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch view.");
      setBusy(false);
    }
  }

  async function changeCompany(nextCompanyId: number) {
    if (busy || !Number.isFinite(nextCompanyId)) return;
    setBusy(true);
    setError("");
    try {
      await applyAdminView({
        mode: mode === "admin" ? "manager" : mode,
        companyId: nextCompanyId,
        employeeId: null,
      });
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch company.");
      setBusy(false);
    }
  }

  async function changeEmployee(nextEmployeeId: number) {
    if (busy || !Number.isFinite(nextEmployeeId)) return;
    setBusy(true);
    setError("");
    try {
      await applyAdminView({
        mode: "employee",
        companyId: info?.resolvedCompanyId ?? access.companyId ?? undefined,
        employeeId: nextEmployeeId,
      });
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch employee.");
      setBusy(false);
    }
  }

  const short = modeShort(mode);
  const buttonTone =
    tone === "navy"
      ? "border-white/30 bg-white/10 text-white hover:bg-white/20"
      : "border-line bg-white text-pine-deep hover:border-pine hover:bg-[#e7f1ff]";

  const companies = info?.companies ?? [];
  const showCompany = companies.length > 0 && (mode === "manager" || mode === "employee");
  const showEmployee = mode === "employee" && (info?.employees.length ?? 0) > 0;

  return (
    <div ref={rootRef} data-super-admin-view-bar className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={short ? `Super Admin, viewing ${short}` : "Super Admin"}
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-9 max-w-[9.5rem] items-center gap-1 rounded-full border px-2.5 text-xs font-semibold shadow-sm transition disabled:opacity-60 sm:max-w-none ${buttonTone}`}
      >
        <Shield size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate sm:hidden">Super Admin</span>
        <span className="hidden truncate sm:inline">Super Admin{short ? ` · ${short}` : ""}</span>
        <ChevronDown size={14} aria-hidden="true" className={`shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Super Admin views"
          className={`absolute z-[70] mt-2 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-white p-2 text-ink shadow-xl ${align === "right" ? "right-0" : "left-0"}`}
        >
          <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Switch view</p>
          <div className="grid gap-0.5">
            {VIEW_OPTIONS.map((option) => {
              const active = option.mode === mode;
              const Icon = option.icon;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  disabled={busy}
                  onClick={() => void switchMode(option.mode)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-sm ${active ? "bg-[#e7f1ff] font-semibold text-pine-deep" : "text-ink hover:bg-paper"} disabled:opacity-60`}
                >
                  <Icon size={16} aria-hidden="true" className="shrink-0 text-pine" />
                  <span className="min-w-0 flex-1">{option.label}</span>
                  {active ? <Check size={16} aria-hidden="true" className="shrink-0 text-pine" /> : null}
                </button>
              );
            })}
          </div>

          {showCompany ? (
            <label className="mt-2 block border-t border-line px-2 pt-2 text-xs font-medium text-muted">
              Preview company
              <select
                aria-label="Preview company"
                disabled={busy}
                value={info?.resolvedCompanyId ?? ""}
                onChange={(event) => void changeCompany(Number(event.target.value))}
                className="mt-1 min-h-11 w-full rounded-xl border border-line bg-paper px-2.5 text-sm text-ink"
              >
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {showEmployee ? (
            <label className="mt-2 block px-2 pb-1 text-xs font-medium text-muted">
              Preview employee
              <select
                aria-label="Preview employee"
                disabled={busy}
                value={info?.resolvedEmployeeId ?? ""}
                onChange={(event) => void changeEmployee(Number(event.target.value))}
                className="mt-1 min-h-11 w-full rounded-xl border border-line bg-paper px-2.5 text-sm text-ink"
              >
                {info?.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} ({employee.role})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {error ? <p className="px-2 py-1 text-xs text-red-700">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function SuperAdminHeaderSwitcher() {
  return <SuperAdminDropdown tone="light" align="right" />;
}

export function SuperAdminViewBar({
  placement = "bar",
}: {
  placement?: "bar" | "inline" | "sidebar" | "floating";
}) {
  if (placement === "sidebar") {
    return (
      <div className="hidden px-3 pb-3 md:block lg:px-4">
        <SuperAdminDropdown tone="navy" align="left" />
      </div>
    );
  }
  if (placement === "inline") {
    return <SuperAdminDropdown tone="navy" align="right" />;
  }
  if (placement === "floating") {
    return (
      <div className="pointer-events-none fixed right-3 top-3 z-[60]">
        <div className="pointer-events-auto">
          <SuperAdminDropdown tone="light" align="right" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-end px-3 py-1.5">
      <SuperAdminDropdown tone="light" align="right" />
    </div>
  );
}
