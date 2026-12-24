"use client";
import { asPayFrequency } from "@/lib/pay-schedule";

import { useMemo, useState } from "react";
import { api, money } from "@/lib/api";
import type { Department, JobRole, PayFrequency } from "@/lib/types";
import { Badge, Button, Field, inputClass, Modal } from "@/components/ui";

export type HireOffer = {
  id: number;
  employeeId: number | null;
  candidateId: number | null;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  roleId: number | null;
  departmentId: number;
  departmentName: string;
  payRate: number;
  payFrequency: PayFrequency;
  startDate: string;
  customMessage: string;
  status: string;
  emailStatus: string;
  emailSubject: string;
  emailBody: string;
  declineReason?: string;
  tokenExpiresAt: string;
};

export type OfferEmailResult = {
  offer: HireOffer;
  email: {
    to: string;
    subject: string;
    body: string;
    html?: string;
    status: "sent" | "preview" | "failed";
    detail: string;
    onboardingUrl: string;
    onboardingPath: string;
  };
};

export type OfferDraft = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  roleId: number;
  departmentId: number;
  payRate: string;
  payFrequency: PayFrequency;
  startDate: string;
  customMessage: string;
  candidateId?: number;
};

export function emptyOfferDraft(
  role: JobRole | undefined,
  departmentId: number,
  startDate: string,
  payFrequency: PayFrequency = "biweekly",
): OfferDraft {
  return {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    roleId: role?.id ?? 0,
    departmentId: role?.departmentId ?? departmentId,
    payRate: (role?.defaultPayRate || 16).toFixed(2),
    payFrequency,
    startDate,
    customMessage: "",
  };
}

export function onboardingLabel(status: string | undefined): string {
  if (status === "offer_sent") return "Offer Sent";
  if (status === "offer_accepted") return "Offer Accepted";
  if (status === "offer_declined") return "Offer Declined";
  if (status === "in_progress") return "In Progress";
  if (status === "pending_verification") return "Pending Verification";
  if (status === "verified") return "Verified";
  return "Verified";
}

export function i9Label(status: string | undefined): string {
  if (status === "section_1_complete") return "Section 1 Complete";
  if (status === "verified") return "Verified";
  return "Not Started";
}

export function statusTone(status: string | undefined): "neutral" | "good" | "warn" | "bad" | "pine" {
  if (status === "verified") return "good";
  if (status === "pending_verification" || status === "section_1_complete") return "warn";
  if (status === "offer_sent" || status === "not_started") return "pine";
  if (status === "offer_declined") return "bad";
  return "neutral";
}

export function OfferFormModal({
  title,
  draft,
  roles,
  departments,
  hidePay,
  saving,
  onChange,
  onClose,
  onSubmit,
}: {
  title: string;
  draft: OfferDraft;
  roles: JobRole[];
  departments: Department[];
  hidePay: boolean;
  saving: boolean;
  onChange: (draft: OfferDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <input className={inputClass} value={draft.firstName} onChange={(event) => onChange({ ...draft, firstName: event.target.value })} />
          </Field>
          <Field label="Last name">
            <input className={inputClass} value={draft.lastName} onChange={(event) => onChange({ ...draft, lastName: event.target.value })} />
          </Field>
        </div>
        <Field label="Email">
          <input className={inputClass} type="email" value={draft.email} onChange={(event) => onChange({ ...draft, email: event.target.value })} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={draft.phone} onChange={(event) => onChange({ ...draft, phone: event.target.value })} />
        </Field>
        <Field label="Role">
          <select
            className={inputClass}
            value={draft.roleId}
            onChange={(event) => {
              const roleId = Number(event.target.value);
              const role = roles.find((item) => item.id === roleId);
              onChange({
                ...draft,
                roleId,
                departmentId: role?.departmentId ?? draft.departmentId,
                payRate: hidePay ? draft.payRate : (role?.defaultPayRate ?? Number(draft.payRate)).toFixed(2),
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
            onChange={(event) => onChange({ ...draft, departmentId: Number(event.target.value) })}
          >
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {hidePay ? null : (
            <Field label="Pay rate">
              <input className={inputClass} inputMode="decimal" value={draft.payRate} onChange={(event) => onChange({ ...draft, payRate: event.target.value })} />
            </Field>
          )}
          <Field label="Pay frequency">
            <select
              className={inputClass}
              value={draft.payFrequency}
              onChange={(event) => onChange({ ...draft, payFrequency: asPayFrequency(event.target.value) })}
            >
              <option value="weekly">Weekly</option>
              <option value="biweekly">Biweekly</option>
              <option value="semimonthly">Semimonthly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          <Field label="Start date">
            <input className={inputClass} type="date" value={draft.startDate} onChange={(event) => onChange({ ...draft, startDate: event.target.value })} />
          </Field>
        </div>
        <Field label="Custom offer message">
          <textarea
            className={`${inputClass} min-h-24 py-2`}
            value={draft.customMessage}
            onChange={(event) => onChange({ ...draft, customMessage: event.target.value })}
          />
        </Field>
        <Button type="submit" disabled={saving}>
          Send offer letter
        </Button>
      </form>
    </Modal>
  );
}

export function OfferEmailModal({ result, onClose }: { result: OfferEmailResult; onClose: () => void }) {
  const [copied, setCopied] = useState("");
  const localLink = useMemo(() => {
    if (typeof window === "undefined") return result.email.onboardingUrl;
    return `${window.location.origin}${result.email.onboardingPath}`;
  }, [result.email.onboardingPath, result.email.onboardingUrl]);

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied("Could not copy");
    }
  }

  return (
    <Modal title="Offer letter email" onClose={onClose}>
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone={result.email.status === "sent" ? "good" : result.email.status === "failed" ? "bad" : "warn"}>
            {result.email.status === "sent" ? "Email sent" : result.email.status === "failed" ? "Email failed" : "Preview only"}
          </Badge>
          <Badge>{onboardingLabel(result.offer.status)}</Badge>
        </div>
        <p className="text-sm leading-6 text-muted">{result.email.detail}</p>
        <p className="text-sm">
          To {result.email.to}
          <span className="block text-xs text-muted">{result.email.subject}</span>
        </p>
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-2xl bg-paper p-3 text-xs leading-5">{result.email.body}</pre>
        <p className="break-all text-xs text-muted">{result.email.onboardingUrl}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void copy(result.email.onboardingUrl, "Canonical link copied")}>Copy Onboarding Link</Button>
          {localLink !== result.email.onboardingUrl ? (
            <Button variant="secondary" onClick={() => void copy(localLink, "Local link copied")}>
              Copy local link
            </Button>
          ) : null}
        </div>
        {copied ? <p className="text-sm text-muted">{copied}</p> : null}
      </div>
    </Modal>
  );
}

export async function sendOffer(draft: OfferDraft): Promise<OfferEmailResult> {
  return api<OfferEmailResult>("/api/offers", {
    method: "POST",
    body: JSON.stringify({
      ...draft,
      payRate: Number(draft.payRate),
    }),
  });
}

export async function resendOffer(offerId: number): Promise<OfferEmailResult> {
  return api<OfferEmailResult>(`/api/offers/${offerId}`, { method: "POST", body: JSON.stringify({}) });
}

export function OfferStatusLine({ offer, hidePay }: { offer: HireOffer; hidePay: boolean }) {
  return (
    <p className="text-xs text-muted">
      {offer.role} · {offer.departmentName}
      {hidePay ? "" : ` · ${money(offer.payRate)}/hr`} · starts {offer.startDate}
    </p>
  );
}
