"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { Button, Field, inputClass } from "@/components/ui";
import type { IndustryId } from "@/lib/industries";
import type { PayFrequency } from "@/lib/types";
import { PLANS, planByTier, type Plan } from "@/lib/plans";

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

export function SignInScreen({ initialMode = "signin" }: { initialMode?: "signin" | "signup" }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState<IndustryId | "">("");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("150");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [termsAccepted, setTermsAccepted] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setError(ERRORS[params.get("error") ?? ""] ?? "");
    const fromUrl = params.get("plan");
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(PLAN_KEY);
      if (fromUrl && planByTier(fromUrl)) window.sessionStorage.setItem(PLAN_KEY, fromUrl);
    } catch {
      stored = null;
    }
    setPlan(planByTier(fromUrl ?? "") ?? (stored ? planByTier(stored) : null));
    fetch("/api/auth/status")
      .then((response) => response.json())
      .then((data: { googleConfigured?: boolean }) => setConfigured(Boolean(data.googleConfigured)))
      .catch(() => setConfigured(false));
  }, []);

  async function submit() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (mode === "signup" && !termsAccepted) {
        throw new Error("Agree to the Terms of Service and Privacy Policy to continue.");
      }
      const response = await fetch(mode === "signup" ? "/api/auth/signup" : "/api/auth/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password, termsAccepted } : { email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        needs2fa?: boolean;
        previewCode?: string | null;
        previewUrl?: string | null;
        verificationRequired?: boolean;
        mailStatus?: "sent" | "preview" | "failed" | null;
      };
      if (!response.ok) throw new Error(data.error || "Could not sign in.");
      if (data.needs2fa) {
        setNeeds2fa(true);
        setPreviewCode(data.previewCode ?? "");
        setSaving(false);
        return;
      }
      if (data.verificationRequired) {
        if (data.mailStatus === "failed") {
          setError("The confirmation email could not be delivered. You can resend it from the confirmation screen.");
          setNotice("Confirm this email before payroll opens.");
        } else if (data.previewUrl) {
          setNotice(
            `Confirm this email before payroll opens. Email is not configured on this host, so use this link: ${data.previewUrl}`,
          );
        } else {
          setNotice("Check your email for a confirmation link before payroll opens. Check your inbox and spam folder.");
        }
        setAwaitingVerification(true);
      }
      if (mode === "signup" && companyName.trim()) {
        if (!industry) throw new Error("Choose the company industry.");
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
            window.sessionStorage.setItem(COMPANY_KEY, companyName.trim());
            window.sessionStorage.setItem(INDUSTRY_KEY, industry);
            window.sessionStorage.setItem(SCHEDULE_KEY, paySchedule);
          } catch {
            /* ignore */
          }
        }
      }
      if (data.verificationRequired) {
        setSaving(false);
        return;
      }
      const me = await fetch("/api/me").then((response) => response.json().catch(() => ({}))) as {
        superAdmin?: boolean;
        companyId?: number | null;
        billingActive?: boolean;
      };
      window.location.href = me.superAdmin ? "/admin" : me.companyId && !me.billingActive ? "/billing" : "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSaving(false);
    }
  }

  const signup = mode === "signup";

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_12px_40px_rgba(13,63,143,0.08)]">
        <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#5b9dff,#e2558a)]" />
        <div className="p-6 sm:p-8">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll"
            width={88}
            height={88}
            className="h-20 w-20 rounded-[1.25rem] object-cover"
            priority
          />
          <Link href="/" className="mt-5 inline-block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</Link>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">{signup ? "Add your company" : "Sign in"}</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            {signup
              ? "Enter your company name, choose the industry and weekly or biweekly payroll, and create your login. Your company gets its own private workspace and starter roles for that type of business."
              : "Sign in with email and password, or with Google, to open your company's workspace."}
          </p>
          {signup && plan ? (
            <p className="mt-4 rounded-2xl bg-[#ffe3ee] px-4 py-3 text-sm text-pine-deep">
              Selected plan: <strong>{plan.name}</strong> (${plan.monthlyPrice.toFixed(2)} / month). You can confirm it on the Billing page after setup.
            </p>
          ) : null}
          {signup && !plan ? (
            <p className="mt-4 text-sm text-muted">
              Not sure which plan?{" "}
              <Link href="/#pricing" className="text-pine underline">
                See all plans &amp; pricing
              </Link>
              .
            </p>
          ) : null}
          {error ? <p className="mt-4 text-sm text-alert">{error}</p> : null}
          {notice ? <p className="mt-4 text-sm leading-6 text-muted">{notice}</p> : null}
          <form
            className="mt-5 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {signup ? (
              <Field label="Company name">
                <input
                  className={inputClass}
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  autoComplete="organization"
                  maxLength={80}
                  placeholder="Your company's legal or business name"
                />
              </Field>
            ) : null}
            {signup ? <IndustrySelect value={industry} onChange={setIndustry} required={companyName.trim() !== ""} /> : null}
            {signup ? <PayScheduleSelect value={paySchedule} onChange={setPaySchedule} required={companyName.trim() !== ""} /> : null}
            {signup ? (
              <>
                <Field label="Worksite address">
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
                  <input className={inputClass} value={radiusMeters} onChange={(event) => setRadiusMeters(event.target.value)} />
                </Field>
                <Field label="Company timezone">
                  <input className={inputClass} value={timezone} onChange={(event) => setTimezone(event.target.value)} />
                </Field>
              </>
            ) : null}
            {needs2fa ? (
              <Field label="Two-factor code">
                <input className={inputClass} value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} />
              </Field>
            ) : null}
            {previewCode ? <p className="text-sm text-muted">Email is not configured. Use code {previewCode}.</p> : null}
            {signup ? (
              <Field label="Your name">
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
              </Field>
            ) : null}
            <Field label={signup ? "Login email" : "Email"}>
              <input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </Field>
            <Field label={signup ? "Create a password" : "Password"}>
              <input
                className={inputClass}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={signup ? "new-password" : "current-password"}
                required
              />
            </Field>
            {signup ? (
              <p className="text-xs text-muted">
                Use at least 10 characters. Joining a company as an employee? Leave the company name blank and use the email on your invite.
              </p>
            ) : null}
            {signup ? (
              <label className="flex items-start gap-3 text-sm leading-6">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" className="text-pine underline" target="_blank">Terms of Service</Link>
                  {" "}and{" "}
                  <Link href="/privacy" className="text-pine underline" target="_blank">Privacy Policy</Link>
                </span>
              </label>
            ) : null}
            {awaitingVerification ? (
              <Button
                type="button"
                onClick={() => {
                  window.location.href = "/";
                }}
              >
                Continue to email confirmation
              </Button>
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
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not verify that code."));
                }}
              >
                Verify code
              </Button>
            ) : (
              <Button type="submit" disabled={saving}>
                {signup ? (saving ? "Setting up…" : "Add Company & Create Login") : "Sign in"}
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
          </p>
          {signup ? (
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
              {PLANS.map((item) => (
                <Link
                  key={item.tier}
                  href={`/signup?plan=${item.tier}`}
                  onClick={() => setPlan(item)}
                  className={`rounded-full border px-3 py-1 ${plan?.tier === item.tier ? "border-pine text-pine-deep" : "border-line"}`}
                >
                  {item.name} · ${item.monthlyPrice.toFixed(0)}/mo
                </Link>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className="mt-3 text-sm text-pine"
            onClick={() => {
              setMode(signup ? "signin" : "signup");
              setError("");
              setNotice("");
            }}
          >
            {signup ? "Already have an account? Sign in" : "New company? Add your company"}
          </button>
          <p className="mt-6 text-xs text-muted">© 2026 Blossom Payroll · Owned by Gabriel Eduardo Rafael Espinoza</p>
          {configured === false ? (
            <p className="mt-4 rounded-2xl bg-paper px-4 py-3 text-sm leading-6 text-muted">
              Google sign-in is not configured yet. Email and password still work.
            </p>
          ) : null}
          <a
            href={configured && (!signup || termsAccepted) ? "/api/auth/google" : undefined}
            aria-disabled={!configured || (signup && !termsAccepted)}
            onClick={(event) => {
              if (signup && !termsAccepted) {
                event.preventDefault();
                setError("Agree to the Terms of Service and Privacy Policy to continue.");
                return;
              }
              if (signup && termsAccepted) {
                document.cookie = "blossom_terms=2026-12-22; path=/; max-age=1800; samesite=lax";
              }
            }}
            className={`mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-full px-4 text-sm font-medium ${
              configured ? "border border-line bg-white text-ink hover:bg-paper" : "pointer-events-none bg-line text-muted"
            }`}
          >
            {signup ? "Continue with Google" : "Sign in with Google"}
          </a>
        </div>
      </section>
    </main>
  );
}
