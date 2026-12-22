"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, ErrorBanner, Field, inputClass } from "@/components/ui";
import { i9Label, onboardingLabel, statusTone } from "@/components/OfferDesk";
import { I9LegalNotice } from "@/components/I9LegalNotice";
import { I9OfficialUpload } from "@/components/I9OfficialUpload";

export type VerificationRecord = {
  employeeId: number;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  departmentName: string;
  startDate: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
  w4FilingStatus: string;
  w4ExtraWithholding: number;
  bankName: string;
  bankRoutingLast4: string;
  bankAccountLast4: string;
  bankAccountType: string;
  detailsCompletedAt: string | null;
  i9LegalFirstName: string;
  i9LegalLastName: string;
  i9Address: string;
  i9DateOfBirth: string;
  i9SsnLast4: string;
  i9Citizenship: string;
  i9WorkAuthExpires: string;
  i9EmployeeSignature: string;
  i9EmployeeSignedAt: string | null;
  i9Status: string;
  onboardingStatus: string;
  verifiedByName: string;
  verifiedAt: string | null;
  offerSignature: string;
  offerSignedAt: string | null;
  i9ListType: string;
  i9EmployerName: string;
  i9EmployerTitle: string;
  i9EmployerSignedAt: string | null;
  i9FirstDay: string;
  i9OfficialPdfUploaded?: boolean;
  i9OfficialPdfFilename?: string;
  w4MultipleJobs?: boolean;
  w4DependentsAmount?: number;
  w4OtherIncome?: number;
  w4Deductions?: number;
  w4Exempt?: boolean;
};

export function VerificationPanel({ employeeId, onUpdated }: { employeeId: number; onUpdated?: () => void }) {
  const [record, setRecord] = useState<VerificationRecord | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [listType, setListType] = useState<"A" | "BC">("A");
  const [form, setForm] = useState({
    listATitle: "",
    listAAuthority: "",
    listANumber: "",
    listAExpires: "",
    listBTitle: "",
    listBAuthority: "",
    listBNumber: "",
    listBExpires: "",
    listCTitle: "",
    listCAuthority: "",
    listCNumber: "",
    listCExpires: "",
    firstDay: "",
    employerName: "",
    employerTitle: "Hiring manager",
  });

  async function load() {
    try {
      const result = await api<{ record: VerificationRecord }>(`/api/employees/${employeeId}/verification`);
      setRecord(result.record);
      setForm((current) => ({ ...current, firstDay: current.firstDay || result.record.startDate }));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load verification.");
    }
  }

  useEffect(() => {
    void load();
    // Load once per employee; load closes over the current employeeId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId]);

  async function verifyOnboarding() {
    setSaving(true);
    try {
      const result = await api<{ record: VerificationRecord }>(`/api/employees/${employeeId}/verification`, {
        method: "POST",
        body: JSON.stringify({ action: "verify_onboarding" }),
      });
      setRecord(result.record);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify onboarding.");
    } finally {
      setSaving(false);
    }
  }

  async function verifyI9() {
    setSaving(true);
    try {
      const result = await api<{ record: VerificationRecord }>(`/api/employees/${employeeId}/verification`, {
        method: "POST",
        body: JSON.stringify({ action: "verify_i9", listType, ...form }),
      });
      setRecord(result.record);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete Form I-9.");
    } finally {
      setSaving(false);
    }
  }

  if (!record) return <ErrorBanner message={error} />;

  return (
    <section className="grid gap-4 rounded-3xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Onboarding and Form I-9</h2>
          <p className="text-sm text-muted">
            {record.firstName} {record.lastName} · {record.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={statusTone(record.onboardingStatus)}>{onboardingLabel(record.onboardingStatus)}</Badge>
          <Badge tone={statusTone(record.i9Status)}>I-9 {i9Label(record.i9Status)}</Badge>
        </div>
      </div>
      <ErrorBanner message={error} />
      <I9LegalNotice />
      <I9OfficialUpload
        uploaded={Boolean(record.i9OfficialPdfUploaded)}
        filename={record.i9OfficialPdfFilename}
        uploadUrl={`/api/employees/${employeeId}/i9-pdf`}
        downloadUrl={`/api/employees/${employeeId}/i9-pdf`}
        onUploaded={() => void load()}
      />
      <dl className="grid gap-2 text-sm">
        <Row label="Offer signature" value={record.offerSignature || "Not signed"} />
        <Row label="Phone" value={record.phone || "Not submitted"} />
        <Row
          label="Address"
          value={record.addressLine1 ? `${record.addressLine1}${record.addressLine2 ? `, ${record.addressLine2}` : ""}, ${record.city}, ${record.state} ${record.postalCode}` : "Not submitted"}
        />
        <Row label="Emergency contact" value={record.emergencyName ? `${record.emergencyName} · ${record.emergencyPhone}` : "Not submitted"} />
        <Row label="W-4" value={w4Summary(record)} />
        <Row
          label="Direct deposit"
          value={record.bankAccountLast4 ? `${record.bankName || "Bank"} · account ending ${record.bankAccountLast4}` : "Not submitted"}
        />
        <Row label="I-9 Section 1" value={record.i9EmployeeSignature ? `${record.i9LegalFirstName} ${record.i9LegalLastName} · ${citizenshipLabel(record.i9Citizenship)}` : "Not submitted"} />
      </dl>
      <p className="text-xs leading-5 text-muted">
        Blossom Payroll stores the digital Form I-9 workflow and audit trail. Full Social Security numbers are not stored. Document numbers are kept as last 4 digits only.
      </p>
      {record.onboardingStatus === "pending_verification" || record.onboardingStatus === "verified" ? (
        <Button disabled={saving || record.onboardingStatus === "verified"} onClick={() => void verifyOnboarding()}>
          {record.onboardingStatus === "verified" ? `Onboarding verified${record.verifiedByName ? ` by ${record.verifiedByName}` : ""}` : "Approve / Mark Onboarding Verified"}
        </Button>
      ) : (
        <p className="text-sm text-muted">Onboarding verification opens after the employee finishes the self-service steps.</p>
      )}

      <div className="grid gap-3 rounded-2xl bg-paper p-3">
        <h3 className="font-medium">Form I-9 Section 2</h3>
        <p className="text-sm text-muted">Review the employee&apos;s documents, enter the first day of employment, and sign the employer attestation.</p>
        <Field label="Document list">
          <select className={inputClass} value={listType} onChange={(event) => setListType(event.target.value === "BC" ? "BC" : "A")}>
            <option value="A">List A</option>
            <option value="BC">List B and List C</option>
          </select>
        </Field>
        {listType === "A" ? (
          <>
            <Field label="List A document title">
              <input className={inputClass} placeholder="Document title from the form the employee presented" value={form.listATitle} onChange={(event) => setForm({ ...form, listATitle: event.target.value })} />
            </Field>
            <Field label="Issuing authority">
              <input className={inputClass} placeholder="Issuing authority" value={form.listAAuthority} onChange={(event) => setForm({ ...form, listAAuthority: event.target.value })} />
            </Field>
            <Field label="Document number">
              <input className={inputClass} value={form.listANumber} onChange={(event) => setForm({ ...form, listANumber: event.target.value })} />
            </Field>
            <Field label="Expiration date">
              <input className={inputClass} type="date" value={form.listAExpires} onChange={(event) => setForm({ ...form, listAExpires: event.target.value })} />
            </Field>
          </>
        ) : (
          <>
            <Field label="List B document title">
              <input className={inputClass} placeholder="Document title from the form the employee presented" value={form.listBTitle} onChange={(event) => setForm({ ...form, listBTitle: event.target.value })} />
            </Field>
            <Field label="List B issuing authority">
              <input className={inputClass} placeholder="Issuing authority" value={form.listBAuthority} onChange={(event) => setForm({ ...form, listBAuthority: event.target.value })} />
            </Field>
            <Field label="List B document number">
              <input className={inputClass} value={form.listBNumber} onChange={(event) => setForm({ ...form, listBNumber: event.target.value })} />
            </Field>
            <Field label="List C document title">
              <input className={inputClass} placeholder="Document title from the form the employee presented" value={form.listCTitle} onChange={(event) => setForm({ ...form, listCTitle: event.target.value })} />
            </Field>
            <Field label="List C issuing authority">
              <input className={inputClass} placeholder="Issuing authority" value={form.listCAuthority} onChange={(event) => setForm({ ...form, listCAuthority: event.target.value })} />
            </Field>
            <Field label="List C document number">
              <input className={inputClass} value={form.listCNumber} onChange={(event) => setForm({ ...form, listCNumber: event.target.value })} />
            </Field>
          </>
        )}
        <Field label="First day of employment">
          <input className={inputClass} type="date" value={form.firstDay} onChange={(event) => setForm({ ...form, firstDay: event.target.value })} />
        </Field>
        <Field label="Employer name">
          <input className={inputClass} value={form.employerName} onChange={(event) => setForm({ ...form, employerName: event.target.value })} />
        </Field>
        <Field label="Employer title">
          <input className={inputClass} value={form.employerTitle} onChange={(event) => setForm({ ...form, employerTitle: event.target.value })} />
        </Field>
        <Button disabled={saving || record.i9Status === "verified" || record.i9Status === "not_started"} onClick={() => void verifyI9()}>
          {record.i9Status === "verified" ? "I-9 Verified" : "Verify I-9 (Section 2)"}
        </Button>
        {record.i9Status === "not_started" ? (
          <p className="text-xs text-muted">Section 2 opens after the employee submits Form I-9 Section 1.</p>
        ) : null}
        {record.i9EmployerSignedAt ? (
          <p className="text-xs text-muted">
            Verified by {record.i9EmployerName || "manager"}
            {record.i9EmployerTitle ? `, ${record.i9EmployerTitle}` : ""} on {new Date(record.i9EmployerSignedAt).toLocaleString("en-US")}.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function w4Label(status: string): string {
  if (status === "single") return "Single or married filing separately";
  if (status === "married") return "Married filing jointly";
  if (status === "married_higher") return "Married, withhold at higher single rate";
  if (status === "head_of_household") return "Head of household";
  return status || "Not submitted";
}

function w4Summary(record: VerificationRecord): string {
  if (record.w4Exempt) return "Exempt from federal income tax withholding";
  if (!record.w4FilingStatus) return "Not submitted";
  const extras = [
    record.w4MultipleJobs ? "multiple jobs" : "",
    record.w4DependentsAmount ? `dependents $${record.w4DependentsAmount}` : "",
    record.w4OtherIncome ? `other income $${record.w4OtherIncome}` : "",
    record.w4Deductions ? `deductions $${record.w4Deductions}` : "",
    record.w4ExtraWithholding ? `extra $${record.w4ExtraWithholding}` : "",
  ].filter(Boolean);
  return extras.length ? `${w4Label(record.w4FilingStatus)} · ${extras.join(" · ")}` : w4Label(record.w4FilingStatus);
}

function citizenshipLabel(status: string): string {
  if (status === "us_citizen") return "U.S. Citizen";
  if (status === "noncitizen_national") return "Noncitizen National";
  if (status === "lawful_permanent_resident") return "Lawful Permanent Resident";
  if (status === "alien_authorized") return "Alien Authorized to Work";
  return status || "Not submitted";
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
