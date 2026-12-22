"use client";

import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, ErrorBanner, Field, inputClass } from "@/components/ui";

type OnboardingState = {
  companyName: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  departmentName: string;
  payRate: number;
  payFrequency: string;
  startDate: string;
  customMessage: string;
  letter: string;
  offerSignature: string;
  offerSignedAt: string | null;
  declineReason: string;
  declinedAt: string | null;
  decided: boolean;
  expired: boolean;
  accountExists: boolean;
  onboardingStatus: string;
  detailsCompleted: boolean;
  i9Completed: boolean;
  record: {
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
  } | null;
};

async function publicApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export default function OnboardingPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<OnboardingState | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [signature, setSignature] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [password, setPassword] = useState("");
  const [details, setDetails] = useState({
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    emergencyName: "",
    emergencyPhone: "",
    emergencyRelation: "",
    w4FilingStatus: "single",
    w4ExtraWithholding: "0",
    bankName: "",
    bankRouting: "",
    bankAccount: "",
    bankAccountType: "checking",
  });
  const [i9, setI9] = useState({
    legalFirstName: "",
    legalLastName: "",
    otherLastNames: "",
    address: "",
    dateOfBirth: "",
    ssnLast4: "",
    citizenship: "us_citizen",
    uscisNumber: "",
    workAuthExpires: "",
    attested: false,
    signature: "",
  });

  async function load() {
    try {
      const result = await publicApi<OnboardingState>(`/api/hire-onboarding/${encodeURIComponent(token)}`);
      setState(result);
      const address = result.record?.addressLine1
        ? `${result.record.addressLine1}${result.record.addressLine2 ? `, ${result.record.addressLine2}` : ""}, ${result.record.city}, ${result.record.state} ${result.record.postalCode}`
        : "";
      setI9((current) => ({
        ...current,
        legalFirstName: current.legalFirstName || result.firstName,
        legalLastName: current.legalLastName || result.lastName,
        address: current.address || address,
      }));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this onboarding link.");
    }
  }

  useEffect(() => {
    void load();
    // Load once per token; load closes over the current token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const step = useMemo(() => {
    if (!state) return 1;
    if (state.onboardingStatus === "offer_declined") return 0;
    if (!state.offerSignedAt) return 1;
    if (state.onboardingStatus === "offer_accepted" || state.onboardingStatus === "offer_sent") return 2;
    if (!state.detailsCompleted) return 3;
    if (!state.i9Completed) return 4;
    return 5;
  }, [state]);

  async function submit(path: string, body: unknown) {
    setSaving(true);
    try {
      await publicApi(`/api/hire-onboarding/${encodeURIComponent(token)}${path}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this step.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <Image src="/blossom-logo.jpg" alt="Cherry blossom tree" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover" />
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
          <h1 className="font-display text-3xl text-pine-deep">New hire onboarding</h1>
        </div>
      </div>
      <ErrorBanner message={error} />
      {state ? (
        <div className="grid gap-4">
          <p className="text-sm text-muted">
            {state.companyName} · Step {Math.min(step, 4)} of 4
          </p>
          {step === 0 ? (
            <section className="grid gap-3 rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Offer declined</h2>
              <p className="text-sm leading-6 text-muted">
                You declined this offer{state.declineReason ? `: ${state.declineReason}` : "."} The company hiring dashboard now shows Offer Declined. This link can no longer accept the offer.
              </p>
            </section>
          ) : null}
          {step === 1 ? (
            <section className="grid gap-3 rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Offer letter</h2>
              <p className="text-sm text-muted">
                {state.role} · {state.departmentName} · ${state.payRate.toFixed(2)}/hr · {state.payFrequency} · starts {state.startDate}
              </p>
              <pre className="whitespace-pre-wrap rounded-2xl bg-paper p-4 text-sm leading-6">{state.letter}</pre>
              {state.customMessage ? <p className="text-sm leading-6">{state.customMessage}</p> : null}
              <Field label="Type your full legal name to e-sign">
                <input className={inputClass} value={signature} onChange={(event) => setSignature(event.target.value)} />
              </Field>
              <Button disabled={saving} onClick={() => void submit("/accept", { signature })}>
                Accept offer
              </Button>
              <Field label="Optional decline reason">
                <textarea className={`${inputClass} min-h-20 py-2`} value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} />
              </Field>
              <Button variant="danger" disabled={saving} onClick={() => void submit("/decline", { reason: declineReason })}>
                Decline offer
              </Button>
            </section>
          ) : null}
          {step === 2 ? (
            <section className="grid gap-3 rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Create your password</h2>
              <p className="text-sm leading-6 text-muted">
                Use {state.email} to sign in later at /signin. {state.accountExists ? "This email already has an account, so enter that password to continue." : "Choose a password with at least 10 characters."}
              </p>
              <Field label="Password">
                <input className={inputClass} type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </Field>
              <Button disabled={saving} onClick={() => void submit("/account", { password })}>
                Save password and continue
              </Button>
            </section>
          ) : null}
          {step === 3 ? (
            <section className="grid gap-3 rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Onboarding details</h2>
              <Field label="Phone">
                <input className={inputClass} value={details.phone} onChange={(event) => setDetails({ ...details, phone: event.target.value })} />
              </Field>
              <Field label="Street address">
                <input className={inputClass} value={details.addressLine1} onChange={(event) => setDetails({ ...details, addressLine1: event.target.value })} />
              </Field>
              <Field label="Address line 2">
                <input className={inputClass} value={details.addressLine2} onChange={(event) => setDetails({ ...details, addressLine2: event.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="City">
                  <input className={inputClass} value={details.city} onChange={(event) => setDetails({ ...details, city: event.target.value })} />
                </Field>
                <Field label="State">
                  <input className={inputClass} value={details.state} onChange={(event) => setDetails({ ...details, state: event.target.value })} />
                </Field>
              </div>
              <Field label="ZIP code">
                <input className={inputClass} value={details.postalCode} onChange={(event) => setDetails({ ...details, postalCode: event.target.value })} />
              </Field>
              <Field label="Emergency contact name">
                <input className={inputClass} value={details.emergencyName} onChange={(event) => setDetails({ ...details, emergencyName: event.target.value })} />
              </Field>
              <Field label="Emergency contact phone">
                <input className={inputClass} value={details.emergencyPhone} onChange={(event) => setDetails({ ...details, emergencyPhone: event.target.value })} />
              </Field>
              <Field label="Relationship">
                <input className={inputClass} value={details.emergencyRelation} onChange={(event) => setDetails({ ...details, emergencyRelation: event.target.value })} />
              </Field>
              <Field label="W-4 filing status">
                <select className={inputClass} value={details.w4FilingStatus} onChange={(event) => setDetails({ ...details, w4FilingStatus: event.target.value })}>
                  <option value="single">Single or married filing separately</option>
                  <option value="married">Married filing jointly</option>
                  <option value="married_higher">Married, but withhold at higher single rate</option>
                  <option value="head_of_household">Head of household</option>
                </select>
              </Field>
              <Field label="Extra withholding per paycheck">
                <input className={inputClass} value={details.w4ExtraWithholding} onChange={(event) => setDetails({ ...details, w4ExtraWithholding: event.target.value })} />
              </Field>
              <p className="text-sm text-muted">Direct deposit is optional. Account numbers are stored for payroll and shown later only as last 4 digits.</p>
              <Field label="Bank name">
                <input className={inputClass} value={details.bankName} onChange={(event) => setDetails({ ...details, bankName: event.target.value })} />
              </Field>
              <Field label="Routing number">
                <input className={inputClass} inputMode="numeric" value={details.bankRouting} onChange={(event) => setDetails({ ...details, bankRouting: event.target.value })} />
              </Field>
              <Field label="Account number">
                <input className={inputClass} inputMode="numeric" value={details.bankAccount} onChange={(event) => setDetails({ ...details, bankAccount: event.target.value })} />
              </Field>
              <Field label="Account type">
                <select className={inputClass} value={details.bankAccountType} onChange={(event) => setDetails({ ...details, bankAccountType: event.target.value })}>
                  <option value="checking">Checking</option>
                  <option value="savings">Savings</option>
                </select>
              </Field>
              <Button disabled={saving} onClick={() => void submit("/details", { ...details, w4ExtraWithholding: Number(details.w4ExtraWithholding) })}>
                Save onboarding details
              </Button>
            </section>
          ) : null}
          {step === 4 ? (
            <section className="grid gap-3 rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Form I-9 Section 1</h2>
              <p className="text-sm leading-6 text-muted">
                Blossom Payroll captures the digital Form I-9 workflow and audit trail. Do not enter a full Social Security number. Last 4 digits are optional.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Legal first name">
                  <input className={inputClass} value={i9.legalFirstName} onChange={(event) => setI9({ ...i9, legalFirstName: event.target.value })} />
                </Field>
                <Field label="Legal last name">
                  <input className={inputClass} value={i9.legalLastName} onChange={(event) => setI9({ ...i9, legalLastName: event.target.value })} />
                </Field>
              </div>
              <Field label="Other last names used">
                <input className={inputClass} value={i9.otherLastNames} onChange={(event) => setI9({ ...i9, otherLastNames: event.target.value })} />
              </Field>
              <Field label="Address">
                <input className={inputClass} value={i9.address} onChange={(event) => setI9({ ...i9, address: event.target.value })} />
              </Field>
              <Field label="Date of birth">
                <input className={inputClass} type="date" value={i9.dateOfBirth} onChange={(event) => setI9({ ...i9, dateOfBirth: event.target.value })} />
              </Field>
              <Field label="SSN last 4 (optional)">
                <input className={inputClass} inputMode="numeric" maxLength={4} value={i9.ssnLast4} onChange={(event) => setI9({ ...i9, ssnLast4: event.target.value })} />
              </Field>
              <Field label="Citizenship or work authorization">
                <select className={inputClass} value={i9.citizenship} onChange={(event) => setI9({ ...i9, citizenship: event.target.value })}>
                  <option value="us_citizen">U.S. Citizen</option>
                  <option value="noncitizen_national">Noncitizen National</option>
                  <option value="lawful_permanent_resident">Lawful Permanent Resident</option>
                  <option value="alien_authorized">Alien Authorized to Work</option>
                </select>
              </Field>
              {i9.citizenship === "lawful_permanent_resident" || i9.citizenship === "alien_authorized" ? (
                <>
                  <Field label="USCIS or A-Number">
                    <input className={inputClass} value={i9.uscisNumber} onChange={(event) => setI9({ ...i9, uscisNumber: event.target.value })} />
                  </Field>
                  <Field label="Work authorization expiration">
                    <input className={inputClass} type="date" value={i9.workAuthExpires} onChange={(event) => setI9({ ...i9, workAuthExpires: event.target.value })} />
                  </Field>
                </>
              ) : null}
              <label className="flex items-start gap-3 text-sm leading-6">
                <input type="checkbox" className="mt-1" checked={i9.attested} onChange={(event) => setI9({ ...i9, attested: event.target.checked })} />
                I attest, under penalty of perjury, that I am aware that federal law provides for imprisonment and/or fines for false statements or the use of false documents in connection with the completion of Form I-9.
              </label>
              <Field label="Employee e-signature">
                <input className={inputClass} value={i9.signature} onChange={(event) => setI9({ ...i9, signature: event.target.value })} />
              </Field>
              <Button disabled={saving} onClick={() => void submit("/i9", i9)}>
                Submit Form I-9 Section 1
              </Button>
            </section>
          ) : null}
          {step === 5 ? (
            <section className="rounded-3xl border border-line bg-card p-5">
              <h2 className="font-display text-2xl text-pine-deep">Onboarding submitted</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                Your offer, login, onboarding details, and Form I-9 Section 1 are on file. {state.companyName} will review them and complete Form I-9 Section 2. You can sign in anytime at /signin with {state.email}.
              </p>
            </section>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
