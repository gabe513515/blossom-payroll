"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EmailVerifyForm } from "@/components/EmailVerifyForm";
import { FeedbackLink } from "@/components/FeedbackLink";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { TrustStrip } from "@/components/HowPaydayWorks";
import { UseCurrentLocationButton } from "@/components/UseCurrentLocationButton";
import { AuthErrorAlert, Button, Field, FieldError, controlClass } from "@/components/ui";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import {
  firstFieldErrorKey,
  firstFieldErrorMessage,
  passwordLengthHint,
  validateAuthForm,
} from "@/lib/auth-form";
import type { IndustryId } from "@/lib/industries";
import type { PayFrequency } from "@/lib/types";
import { PLANS, planByTier, planEmployeeLimitLabel, type Plan } from "@/lib/plans";

const ERRORS: Record<string, string> = {
  not_configured: "Google sign-in is not set up yet. Use email and password, or try Google again after it is configured.",
  denied: "Google sign-in was cancelled.",
  state: "That sign-in link expired. Start again from this page.",
  google: "Google could not confirm this account. Use a Google account with a verified email.",
  verify: "That confirmation link is invalid or expired.",
};

const PLAN_KEY = "blossom-selected-plan";
const COMPANY_KEY = "blossom-pending-company";
const INDUSTRY_KEY = "blossom-pending-industry";
const SCHEDULE_KEY = "blossom-pending-schedule";

function scrollIntoCenter(target: HTMLElement | null | undefined) {
  target?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function SignInScreen({
  initialMode = "signin",
  initialPortal = "employer",
  initialPlan = null,
  redirectIfSignedIn = false,
}: {
  initialMode?: "signin" | "signup";
  initialPortal?: "employer" | "employee";
  initialPlan?: Plan["tier"] | null;
  redirectIfSignedIn?: boolean;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [employeePortal, setEmployeePortal] = useState(initialPortal === "employee");

  useEffect(() => {
    if (!redirectIfSignedIn) return;
    fetch("/api/me")
      .then(async (response) => {
        if (!response.ok) return;
        const me = (await response.json().catch(() => ({}))) as {
          superAdmin?: boolean;
          adminViewMode?: "admin" | "manager" | "employee" | "public";
          signedOut?: boolean;
          email?: string;
        };
        if (me.signedOut || !me.email) return;
        if (me.superAdmin && me.adminViewMode === "public") return;
        window.location.replace(me.superAdmin && (!me.adminViewMode || me.adminViewMode === "admin") ? "/admin" : "/");
      })
      .catch(() => undefined);
  }, [redirectIfSignedIn]);

  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("portal");
      if (fromUrl === "employee") setEmployeePortal(true);
      else if (fromUrl === "employer") setEmployeePortal(false);
    } catch {
      /* ignore */
    }
  }, []);

  function selectPortal(next: "employer" | "employee") {
    const nextIsEmployee = next === "employee";
    setEmployeePortal(nextIsEmployee);
    setError("");
    setFieldErrors({});
    try {
      const url = new URL(window.location.href);
      if (nextIsEmployee) url.searchParams.set("portal", "employee");
      else url.searchParams.delete("portal");
      window.history.replaceState({}, "", url.toString());
    } catch {
      /* ignore */
    }
  }
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState<IndustryId | "">("");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [plan, setPlan] = useState<Plan | null>(() => (initialPlan ? planByTier(initialPlan) : null));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [unverifiedAccount, setUnverifiedAccount] = useState(false);
  const [resendingUnverified, setResendingUnverified] = useState(false);
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("150");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const fieldNodes = useRef<Record<string, HTMLElement | null>>({});
  const bannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlError = ERRORS[params.get("error") ?? ""] ?? "";
    setError(urlError);
    const refParam = (params.get("ref") ?? "").trim();
    try {
      if (refParam) {
        window.localStorage.setItem("blossom_ref", refParam);
        document.cookie = `blossom_ref=${encodeURIComponent(refParam)}; path=/; max-age=2592000; samesite=lax`;
        setReferralCode(refParam);
      } else {
        const savedRef = window.localStorage.getItem("blossom_ref") ?? "";
        if (savedRef) setReferralCode(savedRef);
      }
    } catch {
      if (refParam) setReferralCode(refParam);
    }
    const fromUrl = (params.get("plan") ?? "").toLowerCase();
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(PLAN_KEY);
      if (fromUrl && planByTier(fromUrl)) window.sessionStorage.setItem(PLAN_KEY, fromUrl);
    } catch {
      stored = null;
    }
    const resolvedPlan = planByTier(fromUrl) ?? (initialPlan ? planByTier(initialPlan) : null) ?? (stored ? planByTier(stored) : null);
    setPlan(resolvedPlan);
    fetch("/api/auth/status")
      .then((response) => response.json())
      .then((data: { googleConfigured?: boolean }) => setConfigured(Boolean(data.googleConfigured)))
      .catch(() => setConfigured(false));
    if (urlError) {
      window.requestAnimationFrame(() => scrollIntoCenter(bannerRef.current));
    }
  }, [initialPlan]);

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError("");
  }

  function showFormError(message: string, field?: string) {
    setError(message);
    window.requestAnimationFrame(() => {
      scrollIntoCenter((field ? fieldNodes.current[field] : null) ?? bannerRef.current);
    });
  }

  async function submit() {
    setError("");
    setNotice("");
    setUnverifiedAccount(false);
    const nextErrors = validateAuthForm({
      signup: mode === "signup",
      companyName,
      industry,
      name,
      email,
      password,
      termsAccepted,
    });
    setFieldErrors(nextErrors);
    const firstInvalid = firstFieldErrorKey(nextErrors);
    if (firstInvalid) {
      showFormError(firstFieldErrorMessage(nextErrors), firstInvalid);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(mode === "signup" ? "/api/auth/signup" : "/api/auth/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password, termsAccepted, referralCode: referralCode || undefined } : { email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        needs2fa?: boolean;
        previewCode?: string | null;
        previewUrl?: string | null;
        verificationRequired?: boolean;
        mailStatus?: "sent" | "preview" | "failed" | null;
      };
      if (!response.ok) {
        if (data.code === "unverified_account") {
          setUnverifiedAccount(true);
        }
        throw new Error(data.error || "Could not sign in.");
      }
      if (data.needs2fa) {
        setNeeds2fa(true);
        setPreviewCode(data.previewCode ?? "");
        setSaving(false);
        return;
      }
      if (data.verificationRequired) {
        if (data.mailStatus === "failed") {
          setError("The confirmation email could not be delivered. You can resend it from the confirmation screen.");
          setNotice("Confirm this email before payroll opens. Enter the 6-digit code from your email.");
        } else if (data.previewUrl) {
          setNotice(
            `Confirm this email before payroll opens. Email is not configured on this host, so use code ${data.previewCode ?? ""}.`,
          );
        } else {
          setNotice("Check your email for a 6-digit confirmation code and a Confirm my email button. Check your inbox and spam folder.");
        }
        setAwaitingVerification(true);
      }
      if (mode === "signup" && companyName.trim()) {
        if (!industry) throw new Error("Please choose your company's industry.");
        // Create the company right away so the employer lands in their own workspace.
        const created = await fetch("/api/companies", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: companyName.trim(),
            industry,
            paySchedule,
            address,
            latitude: latitude ? Number(latitude) : undefined,
            longitude: longitude ? Number(longitude) : undefined,
            radiusMeters: Number(radiusMeters) || 150,
            timezone,
          }),
        }).catch(() => null);
        if (!created || !created.ok) {
          // Fall back to the "Create your company" step, pre-filled with the name.
          try {
            window.localStorage.setItem(COMPANY_KEY, companyName.trim());
            window.localStorage.setItem(INDUSTRY_KEY, industry);
            window.localStorage.setItem(SCHEDULE_KEY, paySchedule);
          } catch {
            /* ignore */
          }
        }
      }
      if (data.verificationRequired) {
        setSaving(false);
        window.requestAnimationFrame(() => scrollIntoCenter(bannerRef.current));
        return;
      }
      const me = await fetch("/api/me").then((response) => response.json().catch(() => ({}))) as {
        superAdmin?: boolean;
        companyId?: number | null;
        billingActive?: boolean;
        role?: string;
      };
      if (me.superAdmin) {
        window.location.href = "/admin";
      } else if (employeePortal || mode === "signup" && !companyName.trim()) {
        // Employees always land in their own Employee Portal, never in company setup or billing.
        window.location.href = "/";
      } else if (me.companyId && !me.billingActive && me.role === "admin") {
        window.location.href = plan && mode === "signup" ? `/billing?plan=${plan.tier}` : "/billing";
      } else {
        window.location.href = "/";
      }
    } catch (err) {
      showFormError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSaving(false);
    }
  }

  const signup = mode === "signup";
  const passwordHint = passwordLengthHint(password);

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 pb-24 pt-10 sm:pb-10">
      <section className="w-full min-w-0 max-w-md overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_12px_40px_rgba(13,63,143,0.08)]">
        <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#5b9dff,#e2558a)]" />
        <div className="min-w-0 p-6 sm:p-8">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll"
            width={88}
            height={88}
            className="h-20 w-20 rounded-[1.25rem] object-cover"
            priority
          />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <Link href="/" className="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</Link>
            {!awaitingVerification ? (
              <span
                className={
                  employeePortal
                    ? "rounded-full bg-[#ffe3ee] px-3 py-1 text-xs font-semibold text-copper"
                    : "rounded-full bg-[#e7f1ff] px-3 py-1 text-xs font-semibold text-pine-deep"
                }
              >
                {employeePortal ? "Employee Portal" : "Employer Portal"}
              </span>
            ) : null}
          </div>
          {!awaitingVerification ? (
            <div
              role="group"
              aria-label="Choose your account type"
              className="mt-4 grid grid-cols-2 gap-1.5 rounded-full border border-line bg-paper p-1"
            >
              <button
                type="button"
                aria-pressed={!employeePortal}
                onClick={() => selectPortal("employer")}
                className={
                  !employeePortal
                    ? "min-h-11 rounded-full bg-pine px-3 py-2 text-sm font-semibold text-white shadow-sm transition"
                    : "min-h-11 rounded-full px-3 py-2 text-sm font-medium text-pine-deep hover:bg-white/70 transition"
                }
              >
                I&apos;m an Employer
              </button>
              <button
                type="button"
                aria-pressed={employeePortal}
                onClick={() => selectPortal("employee")}
                className={
                  employeePortal
                    ? "min-h-11 rounded-full bg-copper px-3 py-2 text-sm font-semibold text-white shadow-sm transition"
                    : "min-h-11 rounded-full px-3 py-2 text-sm font-medium text-pine-deep hover:bg-white/70 transition"
                }
              >
                I&apos;m an Employee
              </button>
            </div>
          ) : null}
          <h1 className="mt-4 font-display text-4xl text-pine-deep">
            {awaitingVerification
              ? "Confirm your email"
              : employeePortal
              ? signup
                ? "Create your Employee Portal login"
                : "Employee Portal sign in"
              : signup
              ? "Employer Portal: Add your company"
              : "Employer Portal sign in"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            {awaitingVerification
              ? "Enter the 6-digit code from your email, or open the Confirm my email link in that message."
              : employeePortal
              ? signup
                ? "Create your Employee Portal login (no company setup needed). Use the email address your employer has on file for you to view your schedule, timesheets, pay stubs, W-2 summary, and job info."
                : "Sign in to your Employee Portal (no company setup needed). Access your schedule, time clock, timesheets, pay stubs, W-2 summary, and job info."
              : signup
              ? "Set up your company workspace on the Employer Portal: add your company name, industry, and pay schedule to run payroll and invite staff."
              : "Sign in to your Employer Portal to run payroll, manage schedules, approve timesheets, and invite employees."}
          </p>
          {signup && !employeePortal && plan && !awaitingVerification ? (
            <p className="mt-4 rounded-2xl bg-[#ffe3ee] px-4 py-3 text-sm text-pine-deep">
              Selected plan: <strong>{plan.name}</strong> (${plan.monthlyPrice.toFixed(2)} / month, {planEmployeeLimitLabel(plan).toLowerCase()}). You can confirm it on the Billing page after setup.
            </p>
          ) : null}
          {signup && !employeePortal && !awaitingVerification ? (
            <div className="mt-4 grid gap-3">
              <TrustStrip />
              <ol className="grid gap-2 rounded-2xl border border-line bg-paper p-4 text-sm leading-6 text-pine-deep sm:grid-cols-3">
                <li><strong>1. Approve hours.</strong> Your team clocks in, you approve timesheets.</li>
                <li><strong>2. Run payroll.</strong> Taxes and net pay are calculated and stubs go to the Employee Portal.</li>
                <li><strong>3. Pay your team.</strong> Upload the NACHA .ach file to your bank or print voucher checks.</li>
              </ol>
              <p className="text-xs leading-5 text-muted">
                Questions before you start? Call the Midland, Texas founders at{" "}
                <a href="tel:4329945563" className="inline-flex min-h-11 items-center font-semibold underline">432-994-5563</a>.
              </p>
            </div>
          ) : null}
          {signup && !employeePortal && !plan && !awaitingVerification ? (
            <p className="mt-4 text-sm text-muted">
              Not sure which plan?{" "}
              <Link href="/#pricing" className="text-pine underline">
                See all plans &amp; pricing
              </Link>
              .
            </p>
          ) : null}
          <form
            className="mt-5 grid min-w-0 gap-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (awaitingVerification) return;
              void submit();
            }}
          >
            {awaitingVerification ? null : (
              <>
            {signup && !employeePortal ? (
              <Field label="Company name">
                <input
                  className={controlClass()}
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  autoComplete="organization"
                  maxLength={80}
                  placeholder="Your company's legal or business name"
                />
              </Field>
            ) : null}
            {signup && !employeePortal ? (
              <div ref={(node) => { fieldNodes.current.industry = node; }}>
                <IndustrySelect
                  value={industry}
                  onChange={(value) => {
                    setIndustry(value);
                    clearFieldError("industry");
                  }}
                  required={companyName.trim() !== ""}
                  invalid={Boolean(fieldErrors.industry)}
                  error={fieldErrors.industry}
                />
              </div>
            ) : null}
            {signup && !employeePortal ? <PayScheduleSelect value={paySchedule} onChange={setPaySchedule} required={companyName.trim() !== ""} /> : null}
            {signup && !employeePortal ? (
              <>
                <Field label="Worksite address">
                  <input className={controlClass()} value={address} onChange={(event) => setAddress(event.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Worksite latitude (optional, needed for location check)">
                    <input className={controlClass()} value={latitude} onChange={(event) => setLatitude(event.target.value)} />
                  </Field>
                  <Field label="Worksite longitude (optional, needed for location check)">
                    <input className={controlClass()} value={longitude} onChange={(event) => setLongitude(event.target.value)} />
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
                  <input className={controlClass()} value={radiusMeters} onChange={(event) => setRadiusMeters(event.target.value)} />
                </Field>
                <Field label="Company timezone">
                  <input className={controlClass()} value={timezone} onChange={(event) => setTimezone(event.target.value)} />
                </Field>
              </>
            ) : null}
            {needs2fa ? (
              <Field label="Two-factor code">
                <input className={controlClass()} value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} />
              </Field>
            ) : null}
            {previewCode ? <p className="text-sm text-muted">Email is not configured. Use code {previewCode}.</p> : null}
            {signup ? (
              <div ref={(node) => { fieldNodes.current.name = node; }}>
                <Field label="Your name">
                  <input
                    className={controlClass(Boolean(fieldErrors.name))}
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      clearFieldError("name");
                    }}
                    autoComplete="name"
                    required
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                  <FieldError message={fieldErrors.name} />
                </Field>
              </div>
            ) : null}
            <div ref={(node) => { fieldNodes.current.email = node; }}>
              <Field label={signup ? "Login email" : "Email"}>
                <input
                  className={controlClass(Boolean(fieldErrors.email))}
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    clearFieldError("email");
                  }}
                  autoComplete="email"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                <FieldError message={fieldErrors.email} />
              </Field>
            </div>
            <div ref={(node) => { fieldNodes.current.password = node; }}>
              <Field label={signup ? "Create a password" : "Password"}>
                <input
                  className={controlClass(Boolean(fieldErrors.password))}
                  type="password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    clearFieldError("password");
                  }}
                  autoComplete={signup ? "new-password" : "current-password"}
                  required
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <FieldError message={fieldErrors.password} />
              </Field>
            </div>
            {signup ? (
              <p className={`text-xs font-medium ${passwordHint.ok ? "text-green-600" : "text-red-600"}`}>
                {passwordHint.text}
              </p>
            ) : null}
            {signup ? (
              <p className="text-xs text-muted">
                Use at least 10 characters. Joining a company as an employee? Leave the company name blank and use the email on your invite.
              </p>
            ) : null}
            {signup ? (
              <div ref={(node) => { fieldNodes.current.termsAccepted = node; }}>
                <label className={`flex items-start gap-3 text-sm leading-6 ${fieldErrors.termsAccepted ? "rounded-xl border border-red-500 p-3 ring-1 ring-red-500" : ""}`}>
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={termsAccepted}
                    aria-invalid={Boolean(fieldErrors.termsAccepted)}
                    onChange={(event) => {
                      setTermsAccepted(event.target.checked);
                      clearFieldError("termsAccepted");
                    }}
                  />
                  <span>
                    I agree to the{" "}
                    <Link href="/terms" className="text-pine underline" target="_blank">Terms of Service</Link>
                    {" "}and{" "}
                    <Link href="/privacy" className="text-pine underline" target="_blank">Privacy Policy</Link>
                  </span>
                </label>
                <FieldError message={fieldErrors.termsAccepted} />
              </div>
            ) : null}
              </>
            )}
            <div ref={bannerRef} className="grid gap-3">
              {error ? <AuthErrorAlert message={error} /> : null}
              {notice ? <p className="rounded-xl border border-line bg-paper px-4 py-3 text-sm leading-6 text-ink">{notice}</p> : null}
              {unverifiedAccount ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={resendingUnverified || !email}
                  onClick={() => {
                    setResendingUnverified(true);
                    void fetch("/api/auth/resend-verification", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ email }),
                    })
                      .then(async (response) => {
                        const data = (await response.json().catch(() => ({}))) as {
                          error?: string;
                          mailStatus?: "sent" | "preview" | "failed";
                          previewUrl?: string | null;
                          previewCode?: string | null;
                        };
                        if (!response.ok) throw new Error(data.error || "Could not resend the confirmation email.");
                        if (data.mailStatus === "failed") {
                          throw new Error("The confirmation email could not be delivered. Try again in a few minutes.");
                        }
                        setError("");
                        setUnverifiedAccount(false);
                        setNotice(
                          data.previewCode || data.previewUrl
                            ? `Confirmation email saved for preview.${data.previewCode ? ` Use code ${data.previewCode}.` : ""}`
                            : "Confirmation email sent. Check your inbox and spam folder.",
                        );
                      })
                      .catch((err: unknown) =>
                        showFormError(err instanceof Error ? err.message : "Could not resend the confirmation email."),
                      )
                      .finally(() => setResendingUnverified(false));
                  }}
                >
                  {resendingUnverified ? "Sending…" : "Resend confirmation email"}
                </Button>
              ) : null}
            </div>
            {awaitingVerification ? (
              <EmailVerifyForm email={email} />
            ) : needs2fa ? (
              <Button
                type="button"
                disabled={saving}
                onClick={() => {
                  void fetch("/api/auth/2fa/verify", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ code: twoFactorCode }),
                  })
                    .then(async (response) => {
                      const data = (await response.json().catch(() => ({}))) as { error?: string };
                      if (!response.ok) throw new Error(data.error || "Could not verify that code.");
                      window.location.href = "/";
                    })
                    .catch((err: unknown) => showFormError(err instanceof Error ? err.message : "Could not verify that code."));
                }}
              >
                Verify code
              </Button>
            ) : (
              <Button type="submit" disabled={saving}>
                {signup ? (saving ? "Setting up…" : employeePortal || !companyName.trim() ? "Create Employee Login" : "Add Company & Create Login") : employeePortal ? "Sign in to Employee Portal" : "Sign in"}
              </Button>
            )}
          </form>
          {!signup ? (
            <Link href="/forgot-password" className="mt-3 inline-block text-sm text-pine">
              Forgot password?
            </Link>
          ) : null}
          <p className="mt-3 text-xs text-muted">
            <Link href="/privacy" className="underline">Privacy Policy</Link>
            {" · "}
            <Link href="/terms" className="underline">Terms of Service</Link>
            {" · "}
            <FeedbackLink className="inline-flex min-h-9 items-center underline" />
          </p>
          {signup && !employeePortal && !awaitingVerification ? (
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
              {plan ? (
                <p className="w-full text-xs font-semibold text-pine-deep" data-selected-plan={plan.tier}>
                  Selected plan: {plan.name} · ${plan.monthlyPrice.toFixed(0)}/mo ({planEmployeeLimitLabel(plan)})
                </p>
              ) : null}
              {PLANS.map((item) => (
                <Link
                  key={item.tier}
                  href={`/signup?plan=${item.tier}`}
                  onClick={() => setPlan(item)}
                  aria-current={plan?.tier === item.tier ? "true" : undefined}
                  className={`rounded-full border px-3 py-1 ${plan?.tier === item.tier ? "border-pine bg-[#f4f8ff] font-semibold text-pine-deep" : "border-line"}`}
                >
                  {item.name} · ${item.monthlyPrice.toFixed(0)}/mo · {planEmployeeLimitLabel(item)}
                </Link>
              ))}
            </div>
          ) : null}
          {awaitingVerification ? null : (
          <button
            type="button"
            className="mt-3 text-sm text-pine"
            onClick={() => {
              setMode(signup ? "signin" : "signup");
              setError("");
              setNotice("");
              setFieldErrors({});
            }}
          >
            {signup ? "Already have an account? Sign in" : "New company? Add your company"}
          </button>
          )}
          {!awaitingVerification ? (
          <div className="mt-4 rounded-2xl border border-line bg-paper px-4 py-3 text-sm leading-6 text-pine-deep">
            {employeePortal ? (
              <p>
                Are you an employer?{" "}
                <Link href="/signin" className="font-medium underline">Employer sign in</Link>
                {" · "}
                <Link href="/signup" className="font-medium underline">Add your company</Link>
              </p>
            ) : (
              <p>
                Employee?{" "}
                <Link href="/employee" className="font-medium underline">Open your Employee Portal</Link>
                {" "}to see pay stubs, hours, and your schedule. Employees never create a company.
              </p>
            )}
          </div>
          ) : null}
          <p className="mt-6 text-xs leading-5 text-muted">{FOOTER_DISCLAIMER}</p>
          <p className="mt-2 text-xs text-muted">© 2026 Blossom Payroll · Owned by Gabriel Eduardo Rafael Espinoza &amp; Timothy Galloway</p>
          {awaitingVerification || configured !== true ? null : (
          <a
            href={!signup || termsAccepted ? "/api/auth/google" : undefined}
            aria-disabled={signup && !termsAccepted}
            onClick={(event) => {
              if (signup && !termsAccepted) {
                event.preventDefault();
                setFieldErrors((current) => ({
                  ...current,
                  termsAccepted: "Please agree to the Terms of Service and Privacy Policy to continue.",
                }));
                showFormError("Please agree to the Terms of Service and Privacy Policy to continue.", "termsAccepted");
                return;
              }
              if (signup && termsAccepted) {
                document.cookie = "blossom_terms=2026-12-27-v5; path=/; max-age=1800; samesite=lax";
              }
            }}
            className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-line bg-white px-4 text-sm font-medium text-ink hover:bg-paper"
          >
            {signup ? "Continue with Google" : "Sign in with Google"}
          </a>
          )}
        </div>
      </section>
    </main>
  );
}
