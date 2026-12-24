"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { UseCurrentLocationButton } from "@/components/UseCurrentLocationButton";
import { Button, Field, inputClass } from "@/components/ui";

type Timekeeping = {
  mealBreakMinutes: number;
  minBreakMinutes: number;
  maxBreakMinutes: number;
  mealRequiredAfterHours: number;
  mealPaid: boolean;
  overtimeWeeklyHours: number;
  overtimeDailyHours: number | null;
  overtimeMultiplier: number;
  roundingMinutes: number;
  roundingMode: string;
  timezone: string;
};

type Worksite = {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  timezone: string;
  isPrimary: boolean;
};

export function CompanyOps() {
  const [config, setConfig] = useState<Timekeeping | null>(null);
  const [worksites, setWorksites] = useState<Worksite[]>([]);
  const [roles, setRoles] = useState<Array<{ id: number; name: string; permissions: string[] }>>([]);
  const [roleName, setRoleName] = useState("");
  const [siteName, setSiteName] = useState("Main worksite");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radius, setRadius] = useState("150");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [payrollSettings, setPayrollSettings] = useState({
    paydayOffsetDays: 5,
    payrollDisplayName: "",
    payrollFooter: "",
    taxState: "",
    sutaRate: "2.7",
    require2faPayroll: false,
    timezone: "America/Chicago",
  });
  const [shiftSwapEnabled, setShiftSwapEnabled] = useState(false);
  const [shiftSwapRequiresManager, setShiftSwapRequiresManager] = useState(true);
  const [ptoAnnualHours, setPtoAnnualHours] = useState("80");
  const [ptoHoursPerDay, setPtoHoursPerDay] = useState("8");
  const [deductionCode, setDeductionCode] = useState("");
  const [deductionName, setDeductionName] = useState("");
  const [deductionAmount, setDeductionAmount] = useState("0");

  async function load() {
    const [time, sites, permission] = await Promise.all([
      api<{ config: Timekeeping }>("/api/timekeeping"),
      api<{ worksites: Worksite[] }>("/api/worksites"),
      api<{ roles: Array<{ id: number; name: string; permissions: string[] }> }>("/api/permission-roles"),
    ]);
    setConfig(time.config);
    setWorksites(sites.worksites);
    setRoles(permission.roles);
    const settings = await api<{
      company: {
        payday_offset_days: number;
        payroll_display_name: string;
        payroll_footer: string;
        tax_state: string;
        suta_rate?: string | number | null;
        require_2fa_payroll: boolean | number;
        timezone: string;
      };
    }>("/api/payroll-settings");
    setPayrollSettings({
      paydayOffsetDays: Number(settings.company.payday_offset_days ?? 5),
      payrollDisplayName: settings.company.payroll_display_name ?? "",
      payrollFooter: settings.company.payroll_footer ?? "",
      taxState: settings.company.tax_state ?? "",
      sutaRate: String(settings.company.suta_rate ?? 2.7),
      require2faPayroll: Boolean(settings.company.require_2fa_payroll),
      timezone: settings.company.timezone ?? "America/Chicago",
    });
    const company = await api<{ company: { shiftSwapEnabled?: boolean; shiftSwapRequiresManager?: boolean } }>("/api/company");
    setShiftSwapEnabled(Boolean(company.company.shiftSwapEnabled));
    setShiftSwapRequiresManager(company.company.shiftSwapRequiresManager !== false);
    const pto = await api<{ policy: { annualHours: number; hoursPerDay: number } }>("/api/pto");
    setPtoAnnualHours(String(pto.policy.annualHours));
    setPtoHoursPerDay(String(pto.policy.hoursPerDay));
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load company operations."));
  }, []);

  return (
    <div className="mt-5 grid gap-5">
      {error ? <p className="text-sm text-alert">{error}</p> : null}
      {notice ? <p className="text-sm text-muted">{notice}</p> : null}
      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/payroll-settings", {
            method: "PATCH",
            body: JSON.stringify({
              ...payrollSettings,
              deductionCode,
              deductionName,
              deductionAmount: Number(deductionAmount),
            }),
          })
            .then(() => setNotice("Payroll settings saved."))
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save payroll settings."));
        }}
      >
        <h2 className="font-medium">Payroll settings</h2>
        <Field label="Payday offset days">
          <input className={inputClass} value={payrollSettings.paydayOffsetDays} onChange={(event) => setPayrollSettings({ ...payrollSettings, paydayOffsetDays: Number(event.target.value) })} />
        </Field>
        <Field label="Payroll display name">
          <input className={inputClass} value={payrollSettings.payrollDisplayName} onChange={(event) => setPayrollSettings({ ...payrollSettings, payrollDisplayName: event.target.value })} />
        </Field>
        <Field label="Pay stub footer">
          <input className={inputClass} value={payrollSettings.payrollFooter} onChange={(event) => setPayrollSettings({ ...payrollSettings, payrollFooter: event.target.value })} />
        </Field>
        <Field label="Tax state">
          <input className={inputClass} value={payrollSettings.taxState} onChange={(event) => setPayrollSettings({ ...payrollSettings, taxState: event.target.value })} maxLength={2} />
        </Field>
        <p className="-mt-2 text-xs text-muted">Two-letter state, like TX.</p>
        <Field label="Texas SUTA rate (%)">
          <input className={inputClass} type="number" step="0.01" min="0" max="10" inputMode="decimal" value={payrollSettings.sutaRate} onChange={(event) => setPayrollSettings({ ...payrollSettings, sutaRate: event.target.value })} />
        </Field>
        <p className="-mt-2 text-xs text-muted">Your Texas Workforce Commission unemployment tax rate. New Texas employers usually start at 2.7%. It applies to the first $9,000 each employee earns in a year. Shown on payroll as an estimate.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={payrollSettings.require2faPayroll} onChange={(event) => setPayrollSettings({ ...payrollSettings, require2faPayroll: event.target.checked })} />
          Require 2FA to run payroll
        </label>
        <Field label="Deduction code">
          <input className={inputClass} value={deductionCode} onChange={(event) => setDeductionCode(event.target.value)} />
        </Field>
        <Field label="Deduction name">
          <input className={inputClass} value={deductionName} onChange={(event) => setDeductionName(event.target.value)} />
        </Field>
        <Field label="Deduction amount">
          <input className={inputClass} value={deductionAmount} onChange={(event) => setDeductionAmount(event.target.value)} />
        </Field>
        <Button type="submit">Save payroll settings</Button>
      </form>

      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/shift-board", {
            method: "POST",
            body: JSON.stringify({ action: "settings", enabled: shiftSwapEnabled, requiresManager: shiftSwapRequiresManager }),
          })
            .then(() => setNotice("Shift swap and drop settings saved."))
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save shift settings."));
        }}
      >
        <h2 className="font-medium">Shift swap and shift drop</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={shiftSwapEnabled} onChange={(event) => setShiftSwapEnabled(event.target.checked)} />
          Allow employees to swap or drop shifts
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={shiftSwapRequiresManager} onChange={(event) => setShiftSwapRequiresManager(event.target.checked)} />
          Require manager approval after a teammate accepts a swap
        </label>
        <Button type="submit">Save shift settings</Button>
      </form>

      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/pto", {
            method: "PATCH",
            body: JSON.stringify({ annualHours: Number(ptoAnnualHours), hoursPerDay: Number(ptoHoursPerDay) }),
          })
            .then(() => setNotice("PTO policy saved."))
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save the PTO policy."));
        }}
      >
        <h2 className="font-medium">PTO policy</h2>
        <Field label="Annual PTO hours">
          <input className={inputClass} value={ptoAnnualHours} onChange={(event) => setPtoAnnualHours(event.target.value)} />
        </Field>
        <Field label="Hours per PTO day">
          <input className={inputClass} value={ptoHoursPerDay} onChange={(event) => setPtoHoursPerDay(event.target.value)} />
        </Field>
        <Button type="submit">Save PTO policy</Button>
      </form>

      {config ? (
        <form
          className="grid gap-3 rounded-3xl border border-line bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void api("/api/timekeeping", { method: "PATCH", body: JSON.stringify(config) })
              .then(() => setNotice("Timekeeping rules saved."))
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save timekeeping rules."));
          }}
        >
          <h2 className="font-medium">Timekeeping and breaks</h2>
          <Field label="Company timezone">
            <input className={inputClass} value={config.timezone} onChange={(event) => setConfig({ ...config, timezone: event.target.value })} />
          </Field>
          <Field label="Meal break minutes">
            <input className={inputClass} value={config.mealBreakMinutes} onChange={(event) => setConfig({ ...config, mealBreakMinutes: Number(event.target.value) })} />
          </Field>
          <Field label="Meal required after hours">
            <input className={inputClass} value={config.mealRequiredAfterHours} onChange={(event) => setConfig({ ...config, mealRequiredAfterHours: Number(event.target.value) })} />
          </Field>
          <Field label="Minimum break minutes">
            <input className={inputClass} value={config.minBreakMinutes} onChange={(event) => setConfig({ ...config, minBreakMinutes: Number(event.target.value) })} />
          </Field>
          <Field label="Maximum break minutes">
            <input className={inputClass} value={config.maxBreakMinutes} onChange={(event) => setConfig({ ...config, maxBreakMinutes: Number(event.target.value) })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={config.mealPaid} onChange={(event) => setConfig({ ...config, mealPaid: event.target.checked })} />
            Meals are paid
          </label>
          <Field label="Weekly overtime after hours">
            <input className={inputClass} value={config.overtimeWeeklyHours} onChange={(event) => setConfig({ ...config, overtimeWeeklyHours: Number(event.target.value) })} />
          </Field>
          <p className="text-xs text-muted">FLSA requires overtime after 40 hours in a workweek. A higher threshold is not allowed.</p>
          <Field label="Daily overtime after hours">
            <input className={inputClass} value={config.overtimeDailyHours ?? ""} onChange={(event) => setConfig({ ...config, overtimeDailyHours: event.target.value === "" ? null : Number(event.target.value) })} />
          </Field>
          <Field label="Overtime multiplier">
            <input className={inputClass} value={config.overtimeMultiplier} onChange={(event) => setConfig({ ...config, overtimeMultiplier: Number(event.target.value) })} />
          </Field>
          <p className="text-xs text-muted">Overtime must be paid at 1.5 times the regular rate or higher.</p>
          <Field label="Rounding minutes">
            <input className={inputClass} value={config.roundingMinutes} onChange={(event) => setConfig({ ...config, roundingMinutes: Number(event.target.value) })} />
          </Field>
          <Field label="Rounding mode">
            <select className={inputClass} value={config.roundingMode === "down" ? "nearest" : config.roundingMode} onChange={(event) => setConfig({ ...config, roundingMode: event.target.value })}>
              <option value="nearest">Nearest</option>
              <option value="up">Up</option>
            </select>
          </Field>
          <p className="text-xs text-muted">Rounding down is not available because it can shave employee time.</p>
          <Button type="submit">Save timekeeping rules</Button>
        </form>
      ) : null}

      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/worksites", {
            method: "POST",
            body: JSON.stringify({
              name: siteName,
              address,
              latitude: Number(latitude),
              longitude: Number(longitude),
              radiusMeters: Number(radius),
              timezone: config?.timezone ?? "America/Chicago",
              isPrimary: worksites.length === 0,
            }),
          })
            .then(() => load())
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save the worksite."));
        }}
      >
        <h2 className="font-medium">Worksites and geofencing</h2>
        <Field label="Name">
          <input className={inputClass} value={siteName} onChange={(event) => setSiteName(event.target.value)} />
        </Field>
        <Field label="Address">
          <input className={inputClass} value={address} onChange={(event) => setAddress(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Worksite latitude (optional, needed for location check)">
            <input className={inputClass} value={latitude} onChange={(event) => setLatitude(event.target.value)} />
          </Field>
          <Field label="Worksite longitude (optional, needed for location check)">
            <input className={inputClass} value={longitude} onChange={(event) => setLongitude(event.target.value)} />
          </Field>
        </div>
        <UseCurrentLocationButton
          onLocated={(nextLatitude, nextLongitude) => {
            setLatitude(nextLatitude);
            setLongitude(nextLongitude);
            setError("");
          }}
          onError={setError}
        />
        <Field label="Perimeter radius (meters)">
          <input className={inputClass} value={radius} onChange={(event) => setRadius(event.target.value)} />
        </Field>
        <Button type="submit">Add worksite</Button>
        <ul className="grid gap-2 text-sm">
          {worksites.map((site) => (
            <li key={site.id}>
              {site.name} · {site.address || "No address"} · {site.radiusMeters}m
            </li>
          ))}
        </ul>
      </form>

      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/permission-roles", {
            method: "POST",
            body: JSON.stringify({ name: roleName, permissions: ["approve_timesheets", "manage_documents"] }),
          })
            .then(() => {
              setRoleName("");
              return load();
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save the permission role."));
        }}
      >
        <h2 className="font-medium">Custom permission roles</h2>
        <p className="text-sm text-muted">Create roles such as timesheet approver without pay-rate access, payroll viewer, or document manager.</p>
        <Field label="Role name">
          <input className={inputClass} value={roleName} onChange={(event) => setRoleName(event.target.value)} />
        </Field>
        <Button type="submit">Add permission role</Button>
        <ul className="grid gap-1 text-sm">
          {roles.map((role) => (
            <li key={role.id}>{role.name}: {role.permissions.join(", ") || "no extra permissions"}</li>
          ))}
        </ul>
      </form>
    </div>
  );
}
