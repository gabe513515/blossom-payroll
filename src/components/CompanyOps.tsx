"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Field, inputClass } from "@/components/ui";

type Timekeeping = {
  mealBreakMinutes: number;
  minBreakMinutes: number;
  maxBreakMinutes: number;
  mealRequiredAfterHours: number;
  mealPaid: boolean;
  overtimeWeeklyHours: number;
  overtimeDailyHours: number | null;
  roundingMinutes: number;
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

  async function load() {
    const [time, sites, permission] = await Promise.all([
      api<{ config: Timekeeping }>("/api/timekeeping"),
      api<{ worksites: Worksite[] }>("/api/worksites"),
      api<{ roles: Array<{ id: number; name: string; permissions: string[] }> }>("/api/permission-roles"),
    ]);
    setConfig(time.config);
    setWorksites(sites.worksites);
    setRoles(permission.roles);
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load company operations."));
  }, []);

  return (
    <div className="mt-5 grid gap-5">
      {error ? <p className="text-sm text-alert">{error}</p> : null}
      {notice ? <p className="text-sm text-muted">{notice}</p> : null}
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
          <Field label="Daily overtime after hours">
            <input className={inputClass} value={config.overtimeDailyHours ?? ""} onChange={(event) => setConfig({ ...config, overtimeDailyHours: event.target.value === "" ? null : Number(event.target.value) })} />
          </Field>
          <Field label="Rounding minutes">
            <input className={inputClass} value={config.roundingMinutes} onChange={(event) => setConfig({ ...config, roundingMinutes: Number(event.target.value) })} />
          </Field>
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
          <Field label="Latitude">
            <input className={inputClass} value={latitude} onChange={(event) => setLatitude(event.target.value)} />
          </Field>
          <Field label="Longitude">
            <input className={inputClass} value={longitude} onChange={(event) => setLongitude(event.target.value)} />
          </Field>
        </div>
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
