"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorBanner, Field, inputClass } from "@/components/ui";
import { I9LegalNotice } from "@/components/I9LegalNotice";
import { PublicFooter } from "@/components/PublicFooter";

export type SelfOnboardingPublicState = {
  kind: "self_onboarding";
  companyName: string;
  firstName: string;
  lastName: string;
  email: string;
  status: "pending" | "completed" | "expired" | "revoked";
  expiresAt: string;
  prefill: {
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
    emergencyName: string;
    emergencyPhone: string;
    emergencyRelation: string;
  };
};

const sectionClass = "rounded-3xl border border-line bg-white p-4 sm:p-5";
const legendClass = "font-display text-xl text-pine-deep";

export function SelfOnboardingForm({ token, initial }: { token: string; initial: SelfOnboardingPublicState }) {
  const [state] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ directDepositSaved: boolean } | null>(null);
  const [form, setForm] = useState({
    legalFirstName: initial.firstName ?? "",
    legalLastName: initial.lastName ?? "",
    phone: initial.prefill.phone ?? "",
    addressLine1: initial.prefill.addressLine1 ?? "",
    addressLine2: initial.prefill.addressLine2 ?? "",
    city: initial.prefill.city ?? "",
    state: initial.prefill.state ?? "",
    postalCode: initial.prefill.postalCode ?? "",
    emergencyName: initial.prefill.emergencyName ?? "",
    emergencyPhone: initial.prefill.emergencyPhone ?? "",
    emergencyRelation: initial.prefill.emergencyRelation ?? "",
    w4FilingStatus: "single",
    w4Exempt: false,
    w4MultipleJobs: false,
    w4DependentsAmount: "",
    w4OtherIncome: "",
    w4Deductions: "",
    w4ExtraWithholding: "",
    i9OtherLastNames: "",
    dateOfBirth: "",
    citizenship: "us_citizen",
    ssnLast4: "",
    workAuthExpires: "",
    i9Attested: false,
    i9Signature: "",
    bankName: "",
    bankRouting: "",
    bankAccount: "",
    bankAccountType: "checking",
    achAuthorized: false,
  });

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  const bankEntered = Boolean(form.bankName.trim() || form.bankRouting.trim() || form.bankAccount.trim());
  const needsWorkAuth = form.citizenship === "alien_authorized" || form.citizenship === "lawful_permanent_resident";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (bankEntered && !form.achAuthorized) {
      setError("Check the direct deposit ACH authorization box, or clear the bank fields to skip direct deposit.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/self-onboarding/" + encodeURIComponent(token), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; directDepositSaved?: boolean };
      if (!response.ok) throw new Error(data.error || "Could not save your onboarding.");
      setDone({ directDepositSaved: Boolean(data.directDepositSaved) });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your onboarding.");
    } finally {
      setSaving(false);
    }
  }

  const closed = state.status !== "pending";
  const closedMessage =
    state.status === "completed"
      ? "This onboarding link was already used. If you need to change anything, contact your employer."
      : state.status === "expired"
        ? "This onboarding link has expired. Ask your employer to send you a new link."
        : "This onboarding link is no longer active. Ask your employer to send you a new link.";

  return (
    <div className="min-h-screen bg-[#f4f8ff]">
      <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-5 flex items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Blossom Payroll" width={40} height={40} className="h-10 w-10 rounded-xl" />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">New hire self-onboarding</p>
            <h1 className="truncate font-display text-2xl text-pine-deep sm:text-3xl">{state.companyName}</h1>
          </div>
        </div>

        {done ? (
          <section className={sectionClass} role="status">
            <h2 className={legendClass}>You&apos;re all set, {form.legalFirstName}!</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Your information was saved to your employee record at {state.companyName}. Your manager will review your Form I-9
              documents in person. This link is now closed.
            </p>
            <p className="mt-2 text-sm text-muted">
              Direct deposit: {done.directDepositSaved ? "saved securely." : "not added. You can give your bank details to your employer later."}
            </p>
          </section>
        ) : closed ? (
          <section className={sectionClass} role="alert">
            <h2 className={legendClass}>Link unavailable</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{closedMessage}</p>
          </section>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
            <p className="text-sm leading-6 text-muted">
              Hi {state.firstName || "there"}, please fill out your own details below. No password is needed. This secure link
              expires {new Date(state.expiresAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })} and
              can be submitted once.
            </p>
            <ErrorBanner message={error} />

            <section className={sectionClass}>
              <h2 className={legendClass}>1. Your legal name &amp; contact</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Legal first name">
                  <input className={inputClass} autoComplete="given-name" required value={form.legalFirstName} onChange={(e) => set("legalFirstName", e.target.value)} />
                </Field>
                <Field label="Legal last name">
                  <input className={inputClass} autoComplete="family-name" required value={form.legalLastName} onChange={(e) => set("legalLastName", e.target.value)} />
                </Field>
                <Field label="Phone">
                  <input className={inputClass} type="tel" autoComplete="tel" required value={form.phone} onChange={(e) => set("phone", e.target.value)} />
                </Field>
              </div>
            </section>

            <section className={sectionClass}>
              <h2 className={legendClass}>2. Home address</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Street address">
                    <input className={inputClass} autoComplete="address-line1" required value={form.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Apartment, suite, etc. (optional)">
                    <input className={inputClass} autoComplete="address-line2" value={form.addressLine2} onChange={(e) => set("addressLine2", e.target.value)} />
                  </Field>
                </div>
                <Field label="City">
                  <input className={inputClass} autoComplete="address-level2" required value={form.city} onChange={(e) => set("city", e.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="State">
                    <input className={inputClass} autoComplete="address-level1" maxLength={2} required value={form.state} onChange={(e) => set("state", e.target.value.toUpperCase())} />
                  </Field>
                  <Field label="ZIP code">
                    <input className={inputClass} inputMode="numeric" autoComplete="postal-code" required value={form.postalCode} onChange={(e) => set("postalCode", e.target.value)} />
                  </Field>
                </div>
              </div>
            </section>

            <section className={sectionClass}>
              <h2 className={legendClass}>3. Emergency contact</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Contact name">
                  <input className={inputClass} required value={form.emergencyName} onChange={(e) => set("emergencyName", e.target.value)} />
                </Field>
                <Field label="Contact phone">
                  <input className={inputClass} type="tel" required value={form.emergencyPhone} onChange={(e) => set("emergencyPhone", e.target.value)} />
                </Field>
                <Field label="Relationship">
                  <input className={inputClass} required value={form.emergencyRelation} onChange={(e) => set("emergencyRelation", e.target.value)} />
                </Field>
              </div>
            </section>

            <section className={sectionClass}>
              <h2 className={legendClass}>4. Form W-4 withholding</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Filing status">
                  <select className={inputClass} disabled={form.w4Exempt} value={form.w4FilingStatus} onChange={(e) => set("w4FilingStatus", e.target.value)}>
                    <option value="single">Single or married filing separately</option>
                    <option value="married">Married filing jointly</option>
                    <option value="married_higher">Married, but withhold at higher single rate</option>
                    <option value="head_of_household">Head of household</option>
                  </select>
                </Field>
                <label className="flex min-h-11 items-center gap-3 text-sm sm:mt-6">
                  <input type="checkbox" className="h-5 w-5" checked={form.w4Exempt} onChange={(e) => set("w4Exempt", e.target.checked)} />
                  I am exempt from federal income tax withholding
                </label>
                <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
                  <input type="checkbox" className="h-5 w-5" checked={form.w4MultipleJobs} onChange={(e) => set("w4MultipleJobs", e.target.checked)} />
                  I have more than one job, or my spouse also works (W-4 Step 2)
                </label>
                <Field label="Dependents credit ($ per year)">
                  <input className={inputClass} inputMode="decimal" value={form.w4DependentsAmount} onChange={(e) => set("w4DependentsAmount", e.target.value)} />
                </Field>
                <Field label="Other income ($ per year)">
                  <input className={inputClass} inputMode="decimal" value={form.w4OtherIncome} onChange={(e) => set("w4OtherIncome", e.target.value)} />
                </Field>
                <Field label="Deductions ($ per year)">
                  <input className={inputClass} inputMode="decimal" value={form.w4Deductions} onChange={(e) => set("w4Deductions", e.target.value)} />
                </Field>
                <Field label="Extra withholding ($ per paycheck)">
                  <input className={inputClass} inputMode="decimal" value={form.w4ExtraWithholding} onChange={(e) => set("w4ExtraWithholding", e.target.value)} />
                </Field>
              </div>
            </section>

            <section className={sectionClass}>
              <h2 className={legendClass}>5. Form I-9 employment eligibility</h2>
              <div className="mt-3">
                <I9LegalNotice />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Other last names used (optional)">
                  <input className={inputClass} value={form.i9OtherLastNames} onChange={(e) => set("i9OtherLastNames", e.target.value)} />
                </Field>
                <Field label="Date of birth">
                  <input className={inputClass} type="date" required value={form.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
                </Field>
                <Field label="Citizenship or work authorization">
                  <select className={inputClass} value={form.citizenship} onChange={(e) => set("citizenship", e.target.value)}>
                    <option value="us_citizen">U.S. citizen</option>
                    <option value="noncitizen_national">Noncitizen national</option>
                    <option value="lawful_permanent_resident">Lawful permanent resident</option>
                    <option value="alien_authorized">Alien authorized to work</option>
                  </select>
                </Field>
                {needsWorkAuth ? (
                  <Field label={form.citizenship === "alien_authorized" ? "Work authorization expires" : "Work authorization expires (optional)"}>
                    <input className={inputClass} type="date" value={form.workAuthExpires} onChange={(e) => set("workAuthExpires", e.target.value)} />
                  </Field>
                ) : null}
                <Field label="SSN last 4 (optional)">
                  <input className={inputClass} inputMode="numeric" maxLength={4} value={form.ssnLast4} onChange={(e) => set("ssnLast4", e.target.value)} />
                </Field>
                <label className="flex items-start gap-3 text-sm sm:col-span-2">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={form.i9Attested} onChange={(e) => set("i9Attested", e.target.checked)} />
                  <span>I attest, under penalty of perjury, that the information above is true and correct and that I am authorized to work in the United States.</span>
                </label>
                <Field label="Type your full legal name to sign">
                  <input className={inputClass} required value={form.i9Signature} onChange={(e) => set("i9Signature", e.target.value)} />
                </Field>
              </div>
            </section>

            <section className={sectionClass}>
              <h2 className={legendClass}>6. Direct deposit (optional)</h2>
              <p className="mt-1 text-sm text-muted">Bank numbers are encrypted with AES-256 and shown later only as the last 4 digits.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Bank name">
                  <input className={inputClass} value={form.bankName} onChange={(e) => set("bankName", e.target.value)} />
                </Field>
                <Field label="Account type">
                  <select className={inputClass} value={form.bankAccountType} onChange={(e) => set("bankAccountType", e.target.value)}>
                    <option value="checking">Checking</option>
                    <option value="savings">Savings</option>
                  </select>
                </Field>
                <Field label="Routing number (9 digits)">
                  <input className={inputClass} inputMode="numeric" maxLength={9} value={form.bankRouting} onChange={(e) => set("bankRouting", e.target.value)} />
                </Field>
                <Field label="Account number">
                  <input className={inputClass} inputMode="numeric" maxLength={17} value={form.bankAccount} onChange={(e) => set("bankAccount", e.target.value)} />
                </Field>
                {bankEntered ? (
                  <label className="flex items-start gap-3 text-sm sm:col-span-2">
                    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={form.achAuthorized} onChange={(e) => set("achAuthorized", e.target.checked)} />
                    <span>
                      I authorize {state.companyName || "my employer"} to send my pay by direct deposit (ACH credit) to the bank account
                      above, and to make correcting entries if a deposit is sent in error.
                    </span>
                  </label>
                ) : null}
              </div>
            </section>

            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Submit my onboarding"}
            </Button>
            <p className="text-center text-xs text-muted">
              Questions? <Link href="/privacy" className="underline">Read the privacy policy</Link>.
            </p>
          </form>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

