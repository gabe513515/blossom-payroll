"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api, money } from "@/lib/api";
import { INDUSTRIES, type IndustryId } from "@/lib/industries";
import { asPayFrequency, payFrequencyLabel } from "@/lib/pay-schedule";
import type { Department, JobRole, PayFrequency } from "@/lib/types";
import { ManagerOnly } from "@/components/AccessProvider";
import { CompanyOps } from "@/components/CompanyOps";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

type CompanyProfile = {
  id: number;
  name: string;
  industry: IndustryId;
  industryLabel: string;
  paySchedule: PayFrequency;
  autoPayrollEnabled?: boolean;
  autoPayrollRunDay?: number;
  autoPayrollNextRunOn?: string | null;
  autoPayrollPausedReason?: string;
  careersSlug?: string;
};

type RoleDraft = {
  id?: number;
  name: string;
  departmentId: number;
  defaultPayRate: string;
};

export default function CompanyPage() {
  return (
    <ManagerOnly>
      <CompanyDesk />
    </ManagerOnly>
  );
}

function CompanyDesk() {
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState<IndustryId | "">("");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [autoPayrollEnabled, setAutoPayrollEnabled] = useState(false);
  const [autoPayrollRunDay, setAutoPayrollRunDay] = useState("1");
  const [roles, setRoles] = useState<JobRole[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [draft, setDraft] = useState<RoleDraft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const [profile, roleResult, departmentResult] = await Promise.all([
        api<{ company: CompanyProfile }>("/api/company"),
        api<{ roles: JobRole[] }>("/api/roles"),
        api<{ departments: Department[] }>("/api/departments"),
      ]);
      setCompany(profile.company);
      setName(profile.company.name);
      setIndustry(profile.company.industry);
      setPaySchedule(asPayFrequency(profile.company.paySchedule));
      setAutoPayrollEnabled(Boolean(profile.company.autoPayrollEnabled));
      setAutoPayrollRunDay(String(profile.company.autoPayrollRunDay ?? 1));
      setRoles(roleResult.roles);
      setDepartments(departmentResult.departments);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load company settings.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveCompany() {
    if (!industry) {
      setError("Choose the company industry.");
      return;
    }
    setSaving(true);
    try {
      const result = await api<{ company: CompanyProfile }>("/api/company", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          industry,
          paySchedule,
          autoPayrollEnabled,
          autoPayrollRunDay: Number(autoPayrollRunDay),
          pruneStarterRoles: Boolean((window as unknown as { blossomPruneRoles?: boolean }).blossomPruneRoles),
        }),
      });
      setCompany(result.company);
      setNotice("Company details saved. If you changed industry, unused starter roles from the previous industry can be pruned by saving again after choosing replace. Existing payroll history stays in place if you change the pay schedule.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save company details.");
    } finally {
      setSaving(false);
    }
  }

  async function saveRole() {
    if (!draft) return;
    setSaving(true);
    try {
      const payload = {
        name: draft.name,
        departmentId: draft.departmentId,
        defaultPayRate: Number(draft.defaultPayRate),
      };
      if (draft.id) {
        await api(`/api/roles/${draft.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/api/roles", { method: "POST", body: JSON.stringify(payload) });
      }
      setDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the role.");
    } finally {
      setSaving(false);
    }
  }

  async function removeRole(role: JobRole) {
    setSaving(true);
    try {
      await api(`/api/roles/${role.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the role.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Company"
        title="Company and roles"
        description="Choose the industry, weekly, biweekly, semimonthly, or monthly payroll, and the job roles you assign to employees, schedules, and payroll."
      />
      <ErrorBanner message={error} />
      {notice ? <p className="mb-4 rounded-3xl border border-line bg-card p-4 text-sm leading-6">{notice}</p> : null}

      <form
        className="mb-5 grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void saveCompany();
        }}
      >
        <h2 className="font-medium">Company details</h2>
        <Field label="Company name">
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
        </Field>
        <IndustrySelect value={industry} onChange={setIndustry} />
        <PayScheduleSelect value={paySchedule} onChange={setPaySchedule} />
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">Payroll run mode</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="payroll-mode" checked={!autoPayrollEnabled} onChange={() => setAutoPayrollEnabled(false)} />
            Click-to-Run (Manual)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="payroll-mode" checked={autoPayrollEnabled} onChange={() => setAutoPayrollEnabled(true)} />
            Automatic Payroll
          </label>
          <Field label="Days after period close before auto-run">
            <input className={inputClass} value={autoPayrollRunDay} onChange={(event) => setAutoPayrollRunDay(event.target.value)} />
          </Field>
          {autoPayrollEnabled && company?.autoPayrollNextRunOn ? (
            <p className="text-sm text-muted">Next scheduled auto-run: {company.autoPayrollNextRunOn}</p>
          ) : null}
          {autoPayrollEnabled && company?.autoPayrollPausedReason ? <p className="text-sm text-alert">{company.autoPayrollPausedReason}</p> : null}
        </fieldset>
        {company ? (
          <p className="text-sm text-muted">
            Current industry: {INDUSTRIES.find((item) => item.id === company.industry)?.label ?? company.industryLabel}
            {" · "}
            Current payroll: {payFrequencyLabel(company.paySchedule)}
          </p>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            onChange={(event) => {
              (window as unknown as { blossomPruneRoles?: boolean }).blossomPruneRoles = event.target.checked;
            }}
          />
          Replace unused starter roles from the previous industry
        </label>
        <Button type="submit" disabled={saving}>
          Save company
        </Button>
      </form>
      <CompanyOps />

      <section className="rounded-3xl border border-line bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium">Job roles</h2>
            <p className="mt-1 text-sm text-muted">These roles appear when you add employees, post jobs, and review payroll.</p>
          </div>
          <Button
            onClick={() =>
              setDraft({
                name: "",
                departmentId: departments[0]?.id ?? 0,
                defaultPayRate: "16.00",
              })
            }
          >
            <Plus size={16} />
            Add role
          </Button>
        </div>
        {roles.length === 0 ? (
          <p className="text-sm text-muted">No roles yet. Add the first role for this company.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {roles.map((role) => (
              <article key={role.id} className="rounded-2xl bg-paper p-3">
                <p className="font-medium">{role.name}</p>
                <p className="text-sm text-muted">
                  {role.departmentName || "Any department"} · {money(role.defaultPayRate)}/hr default
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setDraft({
                        id: role.id,
                        name: role.name,
                        departmentId: role.departmentId ?? departments[0]?.id ?? 0,
                        defaultPayRate: role.defaultPayRate.toFixed(2),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button variant="danger" disabled={saving} onClick={() => void removeRole(role)}>
                    Remove
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {draft ? (
        <Modal title={draft.id ? "Edit role" : "Add role"} onClose={() => setDraft(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveRole();
            }}
          >
            <Field label="Role name">
              <input className={inputClass} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </Field>
            <Field label="Department">
              <select
                className={inputClass}
                value={draft.departmentId}
                onChange={(event) => setDraft({ ...draft, departmentId: Number(event.target.value) })}
              >
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Default hourly rate">
              <input
                className={inputClass}
                value={draft.defaultPayRate}
                onChange={(event) => setDraft({ ...draft, defaultPayRate: event.target.value })}
              />
            </Field>
            <Button type="submit" disabled={saving}>
              Save role
            </Button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
