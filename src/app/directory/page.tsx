"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Download, Plus, Search, Upload } from "lucide-react";
import { buildEmployeeCsvTemplate, parseEmployeeCsv, type EmployeeCsvParseResult } from "@/lib/employee-csv";
import { api } from "@/lib/api";
import { businessToday } from "@/lib/dates";
import { TEXAS_FINAL_PAY_NOTICE } from "@/lib/legal-disclosures";
import { finalPayDeadline } from "@/lib/termination";
import { asPayFrequency, payFrequencyLabel } from "@/lib/pay-schedule";
import type { AccessLevel, Department, Employee, EmployeeStatus, JobRole, PayFrequency, TerminationType, WorkerType } from "@/lib/types";
import { canManageHiring, canRunPayroll, useAccess } from "@/components/AccessProvider";
import { SelfOnboardingInvitePanel } from "@/components/SelfOnboardingInvitePanel";
import { MaskedMoney, PayRevealToggle } from "@/components/MaskedMoney";
import {
  emptyOfferDraft,
  i9Label,
  OfferEmailModal,
  OfferFormModal,
  onboardingLabel,
  resendOffer,
  sendOffer,
  statusTone,
  type OfferDraft,
  type OfferEmailResult,
} from "@/components/OfferDesk";
import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { PlanCapacityBanner } from "@/components/PlanCapacityBanner";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

type Draft = {
  id?: number;
  firstName: string;
  lastName: string;
  role: string;
  roleId: number;
  departmentId: number;
  payRate: string;
  withholdingPercent: string;
  flatWithholdingOverride: boolean;
  payFrequency: PayFrequency;
  accessLevel: AccessLevel;
  appRole: "manager" | "employee" | "admin";
  phone: string;
  email: string;
  hireDate: string;
  status: EmployeeStatus;
  workerType: WorkerType;
  sendOfferEmail: boolean;
};

const blank = (role: JobRole | undefined, departmentId: number, payFrequency: PayFrequency): Draft => ({
  firstName: "",
  lastName: "",
  role: role?.name ?? "",
  roleId: role?.id ?? 0,
  departmentId: role?.departmentId ?? departmentId,
  payRate: (role?.defaultPayRate ?? 16).toFixed(2),
  withholdingPercent: "",
  flatWithholdingOverride: false,
  payFrequency,
  accessLevel: "staff",
  appRole: "employee",
  phone: "",
  email: "",
  hireDate: businessToday(),
  status: "active",
  workerType: "w2",
  sendOfferEmail: true,
});

export default function DirectoryPage() {
  const access = useAccess();
  if (access.role === "manager") return <ManagerRoster />;
  if (!canRunPayroll(access)) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">Your record</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Open Pay to see your own pay stubs, year-end totals, and direct deposit.</p>
      </section>
    );
  }
  return <DirectoryDesk />;
}

function ManagerRoster() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ employees: Employee[] }>("/api/employees")
      .then((result) => {
        setEmployees(result.employees);
        setError("");
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the roster."));
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Directory"
        title="Team directory"
        description="Managers can see names, roles, and schedules. Pay rates and bank details stay with the company admin."
      />
      <ErrorBanner message={error} />
      <SelfOnboardingInvitePanel />
      <div className="grid gap-3 md:grid-cols-2">
        {employees.map((employee) => (
          <article key={employee.id} className="rounded-3xl border border-line bg-card p-4">
            <p className="font-medium">
              <EmployeeNameButton employeeId={employee.id}>
                {employee.firstName} {employee.lastName}
              </EmployeeNameButton>
            </p>
            <p className="text-sm text-muted">
              {employee.role} · {employee.departmentName}
            </p>
            <p className="mt-2 text-sm">{employee.appRole === "manager" ? "Manager" : "Employee"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge tone={statusTone(employee.onboardingStatus)}>{onboardingLabel(employee.onboardingStatus)}</Badge>
              <Badge tone={statusTone(employee.i9Status)}>I-9 {i9Label(employee.i9Status)}</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              <Link href={`/directory/${employee.id}`} className="inline-flex min-h-11 items-center text-sm text-pine">
                Review verification
              </Link>
              <Link href={`/corrective-actions?employeeId=${employee.id}`} className="inline-flex min-h-11 items-center text-sm text-pine">
                Write-up
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function DirectoryDesk() {
  const access = useAccess();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<JobRole[]>([]);
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [query, setQuery] = useState("");
  const [departmentId, setDepartmentId] = useState("all");
  const [status, setStatus] = useState("all");
  const [error, setError] = useState("");
  const [payVisible, setPayVisible] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [offerDraft, setOfferDraft] = useState<OfferDraft | null>(null);
  const [emailResult, setEmailResult] = useState<OfferEmailResult | null>(null);
  const [offerNotice, setOfferNotice] = useState<{ name: string; result: OfferEmailResult } | null>(null);
  const [copiedLink, setCopiedLink] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importCsv, setImportCsv] = useState("");
  const [importPreview, setImportPreview] = useState<EmployeeCsvParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importDragging, setImportDragging] = useState(false);
  const [importSummary, setImportSummary] = useState("");
  const [savingOffer, setSavingOffer] = useState(false);
  const [offerEmailTouched, setOfferEmailTouched] = useState(false);
  const [termTarget, setTermTarget] = useState<Employee | null>(null);
  const [termDate, setTermDate] = useState(businessToday());
  const [termType, setTermType] = useState<TerminationType>("voluntary");
  const [termReason, setTermReason] = useState("");
  const [termFinalPay, setTermFinalPay] = useState(true);
  const [termSendEmail, setTermSendEmail] = useState(true);
  const [termBusy, setTermBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [paydayOffset, setPaydayOffset] = useState(5);
  useEffect(() => {
    api<{ paydayOffsetDays?: number }>("/api/company")
      .then((company) => setPaydayOffset(Number(company.paydayOffsetDays ?? 5)))
      .catch(() => undefined);
  }, []);

  async function load() {
    try {
      const result = await api<{ employees: Employee[]; departments: Department[]; roles: JobRole[]; paySchedule?: PayFrequency }>(
        "/api/employees",
      );
      setEmployees(result.employees);
      setDepartments(result.departments);
      setRoles(result.roles ?? []);
      setPaySchedule(asPayFrequency(result.paySchedule));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the directory.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return employees.filter((employee) => {
      const haystack = `${employee.firstName} ${employee.lastName} ${employee.role} ${employee.departmentName} ${employee.email} ${employee.phone}`.toLowerCase();
      const matchesQuery = needle === "" || haystack.includes(needle);
      const matchesDepartment = departmentId === "all" || String(employee.departmentId) === departmentId;
      const matchesStatus =
        status === "all"
          ? true
          : status === "terminated_or_inactive"
            ? employee.status === "terminated" || employee.status === "inactive"
            : employee.status === status;
      return matchesQuery && matchesDepartment && matchesStatus;
    });
  }, [employees, query, departmentId, status]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const payload = {
        ...draft,
        payRate: Number(draft.payRate),
        withholdingRate: draft.flatWithholdingOverride ? Number(draft.withholdingPercent) / 100 : 0,
        flatWithholdingOverride: draft.flatWithholdingOverride,
        sendOfferEmail: !draft.id && Boolean(draft.email.trim()) && draft.sendOfferEmail,
      };
      if (draft.id) {
        await api(`/api/employees/${draft.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        setOfferNotice(null);
      } else {
        const created = await api<{
          employee: Employee;
          offer: OfferEmailResult["offer"] | null;
          email: OfferEmailResult["email"] | null;
          offerError?: string;
        }>("/api/employees", { method: "POST", body: JSON.stringify(payload) });
        if (created.offer && created.email) {
          const result = { offer: created.offer, email: created.email };
          setEmailResult(result);
          setOfferNotice({ name: `${created.employee.firstName} ${created.employee.lastName}`, result });
          setCopiedLink("");
        } else if (created.offerError) {
          setError(created.offerError);
          setOfferNotice(null);
        } else {
          setOfferNotice(null);
        }
      }
      setDraft(null);
      setOfferEmailTouched(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the employee.");
    } finally {
      setSaving(false);
    }
  }

  async function submitTermination() {
    if (!termTarget) return;
    setTermBusy(true);
    try {
      const result = await api<{ employee: Employee; removedFutureShifts?: number; emailSent?: boolean; emailDetail?: string }>(
        `/api/employees/${termTarget.id}/terminate`,
        {
          method: "POST",
          body: JSON.stringify({
            terminatedAt: termDate,
            terminationType: termType,
            terminationReason: termReason,
            includeInFinalPay: termFinalPay,
            sendTerminationEmail: termSendEmail,
          }),
        },
      );
      const removed = result.removedFutureShifts ?? 0;
      setStatusNotice(
        `${termTarget.firstName} ${termTarget.lastName} was terminated effective ${termDate}.` +
          (removed > 0 ? ` ${removed} future shift${removed === 1 ? "" : "s"} removed.` : "") +
          (termFinalPay ? " Included in the next payroll run for final pay." : " Excluded from future payroll runs.") +
          " Historical pay stubs and tax records are preserved." +
          (!termSendEmail
            ? " Termination notice email was not sent (turned off)."
            : result.emailSent
              ? " Termination notice email sent."
              : ` Termination notice email was not delivered${result.emailDetail ? ` (${result.emailDetail})` : ""}.`),
      );
      setTermTarget(null);
      setTermReason("");
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not terminate this employee.");
    } finally {
      setTermBusy(false);
    }
  }

  async function rehireEmployee(employee: Employee) {
    setTermBusy(true);
    try {
      await api(`/api/employees/${employee.id}/rehire`, { method: "POST", body: JSON.stringify({}) });
      setStatusNotice(`${employee.firstName} ${employee.lastName} was rehired and marked active.`);
      setError("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rehire this employee.");
    } finally {
      setTermBusy(false);
    }
  }

  const activeCount = employees.filter((e) => e.status === "active").length;
  const terminatedCount = employees.filter((e) => e.status === "terminated" || e.status === "inactive").length;


  return (
    <div>
      <PlanCapacityBanner />
      <PageHeader
        eyebrow="Directory"
        title="Team directory"
        description="Search the roster, assign company roles, and keep pay rate and contact details current."
        actions={
          <>
            <PayRevealToggle visible={payVisible} onToggle={() => setPayVisible((open) => !open)} />
            <Link href="/company" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm">
              Manage roles
            </Link>
            {canManageHiring(access) ? (
              <Button
                variant="secondary"
                onClick={() =>
                  setOfferDraft(
                    emptyOfferDraft(roles[0], departments[0]?.id ?? 1, new Date().toISOString().slice(0, 10), paySchedule),
                  )
                }
              >
                Send offer
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => {
                const blob = new Blob([buildEmployeeCsvTemplate()], { type: "text/csv;charset=utf-8" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = "blossom-employee-import-template.csv";
                document.body.appendChild(link);
                link.click();
                link.remove();
                URL.revokeObjectURL(url);
              }}
            >
              <Download size={16} />
              Download CSV template
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setImportSummary("");
                setImportCsv("");
                setImportPreview(null);
                setImportOpen(true);
              }}
            >
              <Upload size={16} />
              Bulk Import CSV
            </Button>
            <Button
              onClick={() => {
                setOfferEmailTouched(false);
                setDraft(blank(roles[0], departments[0]?.id ?? 1, paySchedule));
              }}
            >
              <Plus size={16} />
              Add employee
            </Button>
          </>
        }
      />
      <ErrorBanner message={error} />
      <SelfOnboardingInvitePanel />
      {statusNotice ? (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-3xl border border-line bg-card p-4 text-sm">
          <p className="text-ink">{statusNotice}</p>
          <button type="button" className="text-xs text-muted" onClick={() => setStatusNotice("")}>
            Dismiss
          </button>
        </div>
      ) : null}
      {offerNotice ? (
        <OfferSentBanner
          name={offerNotice.name}
          result={offerNotice.result}
          copied={copiedLink}
          onCopy={async () => {
            try {
              await navigator.clipboard.writeText(offerNotice.result.email.onboardingUrl);
              setCopiedLink("Onboarding link copied");
            } catch {
              setCopiedLink("Could not copy the onboarding link");
            }
          }}
          onPreview={() => setEmailResult(offerNotice.result)}
          onClose={() => setOfferNotice(null)}
        />
      ) : null}

      <div className="mb-4 grid gap-3 rounded-3xl border border-line bg-card p-3 sm:grid-cols-[1fr_180px_160px]">
        <label className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search name, email, role, department, or phone"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select aria-label="Filter by department" className={inputClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
          <option value="all">All departments</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
        <select aria-label="Filter by status" className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="on_leave">On leave</option>
          <option value="terminated_or_inactive">Terminated / Inactive ({terminatedCount})</option>
          <option value="terminated">Terminated</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>{visible.length} people ({activeCount} active{terminatedCount > 0 ? `, ${terminatedCount} terminated/inactive` : ""})</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStatus("all")}
            className={`rounded-full px-3 py-1 text-xs ${status === "all" ? "bg-pine text-white" : "border border-line bg-white text-pine-deep"}`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setStatus("active")}
            className={`rounded-full px-3 py-1 text-xs ${status === "active" ? "bg-pine text-white" : "border border-line bg-white text-pine-deep"}`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setStatus("terminated_or_inactive")}
            className={`rounded-full px-3 py-1 text-xs ${status === "terminated_or_inactive" ? "bg-pine text-white" : "border border-line bg-white text-pine-deep"}`}
          >
            Terminated / Inactive ({terminatedCount})
          </button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((employee) => (
          <article
            key={employee.id}
            className="rounded-3xl border border-line bg-card p-4 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">
                  <EmployeeNameButton employeeId={employee.id}>
                    {employee.firstName} {employee.lastName}
                  </EmployeeNameButton>
                </p>
                <p className="text-sm text-muted">
                  {employee.role} · {employee.departmentName}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusBadge status={employee.status} />
                <Badge tone={statusTone(employee.onboardingStatus)}>{onboardingLabel(employee.onboardingStatus)}</Badge>
                <Badge tone={statusTone(employee.i9Status)}>I-9 {i9Label(employee.i9Status)}</Badge>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted">Pay rate</dt>
                <dd><MaskedMoney value={employee.payRate} visible={payVisible} suffix="/hr" /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Withholding</dt>
                <dd>
                  {employee.flatWithholdingOverride
                    ? `${(employee.withholdingRate * 100).toFixed(1)}% flat`
                    : employee.w4FilingStatus
                      ? `W-4 ${employee.w4FilingStatus.replaceAll("_", " ")}`
                      : "IRS W-4 brackets"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Pay schedule</dt>
                <dd>{payFrequencyLabel(employee.payFrequency)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Access</dt>
                <dd>{employee.appRole === "manager" ? "Manager" : "Employee"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Hired</dt>
                <dd>{employee.hireDate}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Phone</dt>
                <dd>{employee.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Email</dt>
                <dd className="break-all">{employee.email}</dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/directory/${employee.id}`} className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm text-white">
                View record
              </Link>
              <Link href={`/corrective-actions?employeeId=${employee.id}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm">
                Write-up
              </Link>
              {employee.offerId ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm"
                  onClick={() => {
                    void resendOffer(employee.offerId!)
                      .then((result) => setEmailResult(result))
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not resend the offer."));
                  }}
                >
                  Resend offer
                </button>
              ) : null}
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm"
                onClick={() =>
                  setDraft({
                    id: employee.id,
                    firstName: employee.firstName,
                    lastName: employee.lastName,
                    role: employee.role,
                    roleId: employee.roleId ?? roles.find((role) => role.name === employee.role)?.id ?? 0,
                    departmentId: employee.departmentId,
                    payRate: employee.payRate.toFixed(2),
                    withholdingPercent: employee.flatWithholdingOverride ? (employee.withholdingRate * 100).toFixed(1) : "",
                    flatWithholdingOverride: Boolean(employee.flatWithholdingOverride),
                    payFrequency: employee.payFrequency,
                    accessLevel: employee.accessLevel,
                    appRole: employee.appRole,
                    phone: employee.phone,
                    email: employee.email,
                    hireDate: employee.hireDate,
                    status: employee.status,
                        workerType: employee.workerType ?? "w2",
                    sendOfferEmail: false,
                  })
                }
              >
                Edit
              </button>
              {employee.status === "terminated" || employee.status === "inactive" ? (
                <button
                  type="button"
                  disabled={termBusy}
                  className="inline-flex min-h-11 items-center rounded-full border border-pine bg-white px-4 text-sm font-medium text-pine-deep"
                  onClick={() => void rehireEmployee(employee)}
                >
                  Rehire / Reactivate
                </button>
              ) : access.employeeId !== employee.id ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-full border border-red-200 bg-white px-4 text-sm text-red-700"
                  onClick={() => {
                    setTermTarget(employee);
                    setTermDate(businessToday());
                    setTermType("voluntary");
                    setTermReason("");
                    setTermFinalPay(true);
                    setTermSendEmail(true);
                  }}
                >
                  Terminate
                </button>
              ) : null}
            </div>
            {employee.status === "terminated" ? (
              <p className="mt-3 rounded-2xl bg-paper px-3 py-2 text-xs text-muted">
                Terminated{employee.terminatedAt ? ` on ${employee.terminatedAt}` : ""}
                {employee.terminationType ? ` (${employee.terminationType})` : ""}
                {employee.includeInFinalPay ? " · Pending final pay run" : " · Excluded from regular payroll"}
                {employee.terminationReason ? ` - ${employee.terminationReason}` : ""}
              </p>
            ) : null}
          </article>
        ))}
      </div>

      {offerDraft ? (
        <OfferFormModal
          title="Send offer letter"
          draft={offerDraft}
          roles={roles}
          departments={departments}
          hidePay={false}
          saving={savingOffer}
          onChange={setOfferDraft}
          onClose={() => setOfferDraft(null)}
          onSubmit={() => {
            setSavingOffer(true);
            void sendOffer(offerDraft)
              .then(async (result) => {
                setOfferDraft(null);
                setEmailResult(result);
                await load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not send the offer letter."))
              .finally(() => setSavingOffer(false));
          }}
        />
      ) : null}
      {emailResult ? <OfferEmailModal result={emailResult} onClose={() => setEmailResult(null)} /> : null}

      {importOpen ? (
        <Modal title="Bulk Import Employees (CSV)" onClose={() => setImportOpen(false)}>
          <div className="grid gap-4">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setImportDragging(true);
              }}
              onDragLeave={() => setImportDragging(false)}
              onDrop={async (event) => {
                event.preventDefault();
                setImportDragging(false);
                const file = event.dataTransfer.files?.[0];
                if (!file) return;
                const text = await file.text();
                setImportCsv(text);
                setImportPreview(parseEmployeeCsv(text, new Date().toISOString().slice(0, 10)));
              }}
              className={
                "rounded-2xl border border-dashed p-4 " +
                (importDragging ? "border-pine bg-paper" : "border-line bg-white")
              }
            >
              <p className="text-sm font-semibold text-pine-deep">
                Switching from another provider? Drop your exported employee CSV here
              </p>
              <p className="mt-1 text-sm leading-6 text-muted">
                Column names from your current payroll provider are matched automatically, including Employee Name or
                Full Name, First Name and Last Name, Work Email, Job Title or Position, Pay Type, Hourly Rate, Annual
                Salary, Hire Date or Start Date, Phone, Department, and Status. Annual salaries are converted to an
                hourly rate (salary divided by 2,080 hours). Plan employee limits are checked automatically.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep">
                  <Upload size={15} />
                  Choose CSV file
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      const text = await file.text();
                      setImportCsv(text);
                      setImportPreview(parseEmployeeCsv(text, new Date().toISOString().slice(0, 10)));
                    }}
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const sample = buildEmployeeCsvTemplate();
                    setImportCsv(sample);
                    setImportPreview(parseEmployeeCsv(sample, new Date().toISOString().slice(0, 10)));
                  }}
                >
                  Load sample CSV
                </Button>
              </div>
            </div>
            <textarea
              className={`${inputClass} min-h-36 font-mono text-xs`}
              placeholder="first_name,last_name,email,role,department,pay_rate,worker_type"
              value={importCsv}
              onChange={(event) => {
                const text = event.target.value;
                setImportCsv(text);
                setImportPreview(text.trim() ? parseEmployeeCsv(text, new Date().toISOString().slice(0, 10)) : null);
              }}
            />
            {importPreview ? (
              <div className="rounded-2xl border border-line bg-paper p-3 text-xs">
                <p className="font-semibold text-pine-deep">
                  Ready to import: {importPreview.rows.length} valid row{importPreview.rows.length === 1 ? "" : "s"}
                  {importPreview.errors.length > 0 ? ` · ${importPreview.errors.length} issue${importPreview.errors.length === 1 ? "" : "s"}` : ""}
                </p>
                {importPreview.mappedColumns.length > 0 ? (
                  <p className="mt-2 leading-5 text-muted">
                    <span className="font-medium text-pine-deep">Columns matched:</span>{" "}
                    {importPreview.mappedColumns.map((col) => `${col.source} to ${col.target}`).join(" · ")}
                  </p>
                ) : null}
                {importPreview.ignoredColumns.length > 0 ? (
                  <p className="mt-1 leading-5 text-muted">
                    <span className="font-medium text-pine-deep">Columns not used:</span>{" "}
                    {importPreview.ignoredColumns.join(", ")}
                  </p>
                ) : null}
                {importPreview.rows.length > 0 ? (
                  <ul className="mt-2 grid gap-1 text-muted">
                    {importPreview.rows.slice(0, 5).map((row) => (
                      <li key={row.rowNumber}>
                        Row {row.rowNumber}: {row.firstName} {row.lastName} ({row.workerType.toUpperCase()}) · {row.role} · ${row.payRate.toFixed(2)}/hr
                        {row.convertedFromSalary ? " (from annual salary)" : ""}
                      </li>
                    ))}
                    {importPreview.rows.length > 5 ? <li>…and {importPreview.rows.length - 5} more</li> : null}
                  </ul>
                ) : null}
                {importPreview.errors.length > 0 ? (
                  <ul className="mt-2 grid gap-1 text-alert">
                    {importPreview.errors.slice(0, 5).map((err) => (
                      <li key={`${err.rowNumber}-${err.message}`}>
                        Row {err.rowNumber}: {err.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            {importSummary ? <p className="text-sm font-medium text-pine-deep">{importSummary}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>
                Close
              </Button>
              <Button
                type="button"
                disabled={importing || !importPreview || importPreview.rows.length === 0}
                onClick={async () => {
                  setImporting(true);
                  setImportSummary("");
                  setError("");
                  try {
                    const res = await api<{
                      imported: number;
                      skipped: number;
                      errors: Array<{ rowNumber: number; message: string }>;
                      employees: Employee[];
                    }>("/api/employees/import", {
                      method: "POST",
                      body: JSON.stringify({ csv: importCsv }),
                    });
                    setEmployees(res.employees);
                    setStatusNotice(
                      `Imported ${res.imported} employee${res.imported === 1 ? "" : "s"}${res.skipped > 0 ? ` (${res.skipped} skipped)` : ""}.`,
                    );
                    if (res.errors.length === 0) {
                      setImportOpen(false);
                    } else {
                      setImportSummary(
                        `Imported ${res.imported}, skipped ${res.skipped}. First notice: Row ${res.errors[0].rowNumber}: ${res.errors[0].message}`,
                      );
                    }
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not import CSV.");
                  } finally {
                    setImporting(false);
                  }
                }}
              >
                {importing ? "Importing…" : `Import ${importPreview?.rows.length ?? 0} employees`}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {draft ? (
        <Modal title={draft.id ? "Edit employee" : "Add employee"} onClose={() => setDraft(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <input className={inputClass} value={draft.firstName} onChange={(event) => setDraft({ ...draft, firstName: event.target.value })} />
              </Field>
              <Field label="Last name">
                <input className={inputClass} value={draft.lastName} onChange={(event) => setDraft({ ...draft, lastName: event.target.value })} />
              </Field>
            </div>
            <Field label="Role">
              <select
                className={inputClass}
                value={draft.roleId}
                onChange={(event) => {
                  const roleId = Number(event.target.value);
                  const role = roles.find((item) => item.id === roleId);
                  setDraft({
                    ...draft,
                    roleId,
                    role: role?.name ?? draft.role,
                    departmentId: role?.departmentId ?? draft.departmentId,
                    payRate: draft.id ? draft.payRate : (role?.defaultPayRate ?? Number(draft.payRate)).toFixed(2),
                  });
                }}
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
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
            <Field label="Worker type">
              <select
                className={inputClass}
                value={draft.workerType}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    workerType: event.target.value === "1099" ? "1099" : "w2",
                    flatWithholdingOverride: event.target.value === "1099" ? false : draft.flatWithholdingOverride,
                  })
                }
              >
                <option value="w2">W-2 Employee</option>
                <option value="1099">1099 Contractor ($0 tax withholding)</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pay rate">
                <input className={inputClass} value={draft.payRate} onChange={(event) => setDraft({ ...draft, payRate: event.target.value })} />
              </Field>
              <Field label="Federal withholding">
                <label className="flex items-start gap-3 rounded-2xl border border-line bg-paper px-3 py-3 text-sm leading-6">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={draft.flatWithholdingOverride}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        flatWithholdingOverride: event.target.checked,
                        withholdingPercent: event.target.checked ? draft.withholdingPercent || "18" : "",
                      })
                    }
                  />
                  <span>
                    <span className="font-medium">Use a flat-rate override</span>
                    <span className="mt-1 block text-muted">
                      Leave this off to withhold federal tax from the employee W-4 and IRS brackets.
                    </span>
                  </span>
                </label>
                {draft.flatWithholdingOverride ? (
                  <input
                    className={`${inputClass} mt-2`}
                    value={draft.withholdingPercent}
                    onChange={(event) => setDraft({ ...draft, withholdingPercent: event.target.value })}
                    placeholder="Flat withholding %"
                  />
                ) : null}
              </Field>
              <Field label="Pay schedule">
                <select
                  className={inputClass}
                  value={draft.payFrequency}
                  onChange={(event) => setDraft({ ...draft, payFrequency: event.target.value as PayFrequency })}
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="semimonthly">Semimonthly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </Field>
              <Field label="Hire date">
                <input className={inputClass} type="date" value={draft.hireDate} onChange={(event) => setDraft({ ...draft, hireDate: event.target.value })} />
              </Field>
            </div>
            <Field label="Phone">
              <input className={inputClass} value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
            </Field>
            <Field label="Email">
              <input
                className={inputClass}
                type="email"
                value={draft.email}
                onChange={(event) => {
                  const email = event.target.value;
                  setDraft({
                    ...draft,
                    email,
                    sendOfferEmail: draft.id ? false : offerEmailTouched ? draft.sendOfferEmail : email.trim() !== "",
                  });
                }}
              />
            </Field>
            {!draft.id ? (
              <label className="flex items-start gap-3 rounded-2xl border border-line bg-paper px-3 py-3 text-sm leading-6">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={Boolean(draft.email.trim()) && draft.sendOfferEmail}
                  disabled={!draft.email.trim()}
                  onChange={(event) => {
                    setOfferEmailTouched(true);
                    setDraft({ ...draft, sendOfferEmail: event.target.checked });
                  }}
                />
                <span>
                  <span className="font-medium">Send offer letter &amp; onboarding email</span>
                  <span className="mt-1 block text-muted">
                    Checked by default when an email is entered. Uncheck this if you are adding someone who already works here and does not need an offer.
                  </span>
                </span>
              </label>
            ) : null}
            <Field label="App access">
              <select
                className={inputClass}
                value={draft.appRole}
                onChange={(event) => {
                  const appRole = event.target.value === "admin" ? "admin" : event.target.value === "manager" ? "manager" : "employee";
                  setDraft({
                    ...draft,
                    appRole,
                    accessLevel: appRole === "employee" ? "staff" : "manager",
                  });
                }}
              >
                <option value="employee">Staff / Employee</option>
                <option value="manager">Manager</option>
                {access.role === "admin" ? <option value="admin">Company Admin</option> : null}
              </select>
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={draft.status}
                onChange={(event) => setDraft({ ...draft, status: event.target.value as EmployeeStatus })}
              >
                <option value="active">Active</option>
                <option value="on_leave">On leave</option>
                <option value="inactive">Inactive</option>
                <option value="terminated">Terminated</option>
              </select>
            </Field>
            <Button type="submit" disabled={saving}>
              Save employee
            </Button>
          </form>
        </Modal>
      ) : null}

      {termTarget ? (
        <Modal title={`Terminate ${termTarget.firstName} ${termTarget.lastName}`} onClose={() => setTermTarget(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submitTermination();
            }}
          >
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-ink" role="note">
              <strong>Final paycheck timing:</strong> {TEXAS_FINAL_PAY_NOTICE}
            </p>
            {(() => {
              const deadline = finalPayDeadline({
                state: termTarget.taxState || "TX",
                separation: termType === "voluntary" || termType === "involuntary" ? termType : "other",
                separationDate: termDate || businessToday(),
                payFrequency: paySchedule,
                paydayOffsetDays: paydayOffset,
              });
              return (
                <p className="rounded-2xl border border-line bg-white px-3 py-2 text-sm leading-6 text-ink" data-testid="final-pay-deadline">
                  <strong>Final pay deadline{deadline.estimated ? " (estimated)" : ""}:</strong>{" "}
                  {deadline.deadline ? deadline.deadline : "Choose involuntary or voluntary to calculate."}
                  <span className="block text-xs text-muted">{deadline.rule}</span>
                </p>
              );
            })()}
            <p className="text-sm leading-6 text-muted">
              Confirming immediately ends this person&apos;s access: their active portal sessions are signed out, portal changes are turned off (their pay records stay view-only), Time Clock punches are blocked, POS register access is removed, and future scheduled shifts after the termination date are removed. All historical pay stubs, W-2 wage summaries, and audit records are kept for at least 4 years as required by IRS rules (26 CFR § 31.6001-1).
            </p>
            <Field label="Termination date">
              <input
                className={inputClass}
                type="date"
                required
                value={termDate}
                onChange={(event) => setTermDate(event.target.value)}
              />
            </Field>
            <Field label="Termination type">
              <select
                className={inputClass}
                value={termType}
                onChange={(event) => setTermType(event.target.value as TerminationType)}
              >
                <option value="voluntary">Voluntary resignation</option>
                <option value="involuntary">Involuntary termination</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Reason / notes (internal)">
              <textarea
                className={inputClass}
                rows={3}
                maxLength={500}
                placeholder="Optional internal offboarding notes"
                value={termReason}
                onChange={(event) => setTermReason(event.target.value)}
              />
            </Field>
            <label className="flex items-start gap-2.5 rounded-2xl bg-paper px-3 py-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={termFinalPay}
                onChange={(event) => setTermFinalPay(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-ink">Include in next payroll run for final pay</span>
                <span className="block text-xs text-muted">
                  Check state final-paycheck timing rules. Once paid in the final run, this person is automatically excluded from future regular payroll runs.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 rounded-2xl bg-paper px-3 py-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={termSendEmail}
                onChange={(event) => setTermSendEmail(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-ink">Email a termination notice to this employee</span>
                <span className="block text-xs text-muted">
                  {termTarget.email
                    ? `Sends to ${termTarget.email} with the separation date, type, reason, final-pay timing, and how to get pay stub and W-2 copies.`
                    : "No email address is on file for this employee."}
                </span>
              </span>
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="submit" disabled={termBusy}>
                {termBusy ? "Terminating…" : "Confirm termination"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setTermTarget(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function OfferSentBanner({
  name,
  result,
  copied,
  onCopy,
  onPreview,
  onClose,
}: {
  name: string;
  result: OfferEmailResult;
  copied: string;
  onCopy: () => void;
  onPreview: () => void;
  onClose: () => void;
}) {
  const sent = result.email.status === "sent";
  const failed = result.email.status === "failed";
  return (
    <div className="mb-4 rounded-3xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={sent ? "good" : failed ? "bad" : "warn"}>
              {sent ? "Offer email sent" : failed ? "Offer email failed" : "Offer email preview"}
            </Badge>
            <Badge tone="pine">Offer Sent</Badge>
          </div>
          <p className="mt-2 text-sm leading-6 text-ink">
            {name} was added to the directory. {result.email.detail}
          </p>
          <p className="mt-1 break-all text-xs text-muted">{result.email.onboardingUrl}</p>
        </div>
        <button type="button" className="text-sm text-muted" onClick={onClose}>
          Dismiss
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={onCopy}>Copy onboarding link</Button>
        <Button variant="secondary" onClick={onPreview}>
          {sent ? "View email" : "Email preview"}
        </Button>
      </div>
      {copied ? <p className="mt-2 text-sm text-muted">{copied}</p> : null}
    </div>
  );
}

function StatusBadge({ status }: { status: EmployeeStatus }) {
  if (status === "active") return <Badge tone="good">Active</Badge>;
  if (status === "on_leave") return <Badge tone="warn">On leave</Badge>;
  if (status === "terminated") return <Badge tone="bad">Terminated</Badge>;
  return <Badge>Inactive</Badge>;
}
