"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SignInScreen } from "@/components/SignInScreen";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { Button, Field, inputClass } from "@/components/ui";
import type { IndustryId } from "@/lib/industries";
import type { PayFrequency } from "@/lib/types";

export type Access = {
  role: "admin" | "specialist" | "manager" | "employee";
  level: "manager" | "staff";
  firm: boolean;
  employeeId: number | null;
  companyId: number | null;
  companyName: string;
  name: string;
  email: string;
  linked: boolean;
  emailVerified: boolean;
  superAdmin: boolean;
  billingActive: boolean;
  billingConfigured: boolean;
  billingMessage: string | null;
};

const AccessContext = createContext<Access | null>(null);

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/signin" ||
    pathname === "/signup" ||
    pathname === "/verify" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/privacy" ||
    pathname === "/terms" ||
    pathname.startsWith("/onboarding/") ||
    pathname.startsWith("/careers/") ||
    pathname.startsWith("/apply/")
  );
}

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);

  async function load() {
    try {
      const result = await api<Access & { signedOut?: boolean }>("/api/me");
      if (result.signedOut) {
        setAccess(null);
        setSignedOut(true);
        setError("");
        return;
      }
      setAccess(result);
      setError("");
      setSignedOut(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not read access.";
      if (message === "unauthorized") {
        setSignedOut(true);
        setError("");
        return;
      }
      setError(message);
    }
  }

  useEffect(() => {
    void load();
  }, [pathname]);

  if (signedOut) {
    if (isPublicPath(pathname)) return children;
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      if (typeof window !== "undefined") window.location.replace("/signin");
      return <p className="px-4 py-8 text-sm text-muted">Redirecting to sign in…</p>;
    }
    return <SignInScreen />;
  }
  if (error) {
    return <p className="px-4 py-8 text-sm text-muted">{error}</p>;
  }
  if (!access) {
    if (isPublicPath(pathname)) return children;
    return <p className="px-4 py-8 text-sm text-muted">Checking access…</p>;
  }
  if (!access.emailVerified) {
    return <ConfirmEmailGate email={access.email} />;
  }
  if (access.superAdmin) {
    const onAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
    if (!onAdmin) {
      if (typeof window !== "undefined") window.location.replace("/admin");
      return <p className="px-4 py-8 text-sm text-muted">Opening Super Admin…</p>;
    }
    return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
  }
  if (access.companyId == null) {
    return <CompanySetup access={access} onReady={() => void load()} />;
  }
  if (!access.billingActive) {
    if (pathname !== "/billing") {
      if (typeof window !== "undefined") window.location.replace("/billing");
      return <p className="px-4 py-8 text-sm text-muted">Payment is required before payroll opens…</p>;
    }
    return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (typeof window !== "undefined") window.location.replace("/");
    return <p className="px-4 py-8 text-sm text-muted">This page is not available.</p>;
  }
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

function ConfirmEmailGate({ email }: { email: string }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        mailStatus?: "sent" | "preview" | "failed";
        previewUrl?: string | null;
      };
      if (!response.ok) throw new Error(data.error || "Could not resend the confirmation email.");
      if (data.mailStatus === "failed") {
        throw new Error("The confirmation email could not be delivered. Try again in a few minutes.");
      }
      if (data.previewUrl) {
        setNotice(`Confirmation email saved for preview. Use this link: ${data.previewUrl}`);
      } else {
        setNotice("Confirmation email sent — check your inbox and spam folder");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the confirmation email.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4">
      <section className="w-full max-w-md rounded-[2rem] border border-line bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep">Confirm your email</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          {email} is signed in, but this email is not confirmed yet. Open the confirmation link from your email. If this address is already on a company record, the company admin or payroll specialist can also confirm the account. You can confirm it by signing in with Google using the same email.
        </p>
        {notice ? <p className="mt-3 text-sm leading-6 text-muted">{notice}</p> : null}
        {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="min-h-11 rounded-full bg-pine px-4 text-sm text-white"
            disabled={sending}
            onClick={() => {
              void resend();
            }}
          >
            {sending ? "Sending…" : "Resend confirmation email"}
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full border border-line px-4 text-sm"
            onClick={() => {
              window.location.reload();
            }}
          >
            Check again
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full border border-line px-4 text-sm"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                window.location.href = "/signin";
              });
            }}
          >
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}

function CompanySetup({ access, onReady }: { access: Access; onReady: () => void }) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState<IndustryId | "">("");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("150");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (access.firm) return;
    try {
      const pending = window.sessionStorage.getItem("blossom-pending-company");
      const pendingIndustry = window.sessionStorage.getItem("blossom-pending-industry");
      const pendingSchedule = window.sessionStorage.getItem("blossom-pending-schedule");
      if (pending) {
        setName(pending);
        window.sessionStorage.removeItem("blossom-pending-company");
      }
      if (pendingIndustry) {
        setIndustry(pendingIndustry as IndustryId);
        window.sessionStorage.removeItem("blossom-pending-industry");
      }
      if (pendingSchedule === "weekly" || pendingSchedule === "biweekly") {
        setPaySchedule(pendingSchedule);
        window.sessionStorage.removeItem("blossom-pending-schedule");
      }
    } catch {
      /* ignore */
    }
  }, [access.firm]);

  useEffect(() => {
    if (!access.firm) return;
    api<{ companies: Array<{ id: number; name: string }> }>("/api/companies")
      .then((result) => setCompanies(result.companies))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load client companies."));
  }, [access.firm]);

  async function createCompany() {
    setSaving(true);
    try {
      if (!industry) throw new Error("Choose the company industry.");
      await api("/api/companies", {
        method: "POST",
        body: JSON.stringify(
          access.firm
            ? { name, ownerEmail, industry, paySchedule, address, latitude: latitude ? Number(latitude) : undefined, longitude: longitude ? Number(longitude) : undefined, radiusMeters: Number(radiusMeters) || 150, timezone }
            : { name, industry, paySchedule, address, latitude: latitude ? Number(latitude) : undefined, longitude: longitude ? Number(longitude) : undefined, radiusMeters: Number(radiusMeters) || 150, timezone },
        ),
      });
      onReady();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the company.");
    } finally {
      setSaving(false);
    }
  }

  async function openCompany(companyId: number) {
    setSaving(true);
    try {
      await api("/api/firm/active", { method: "POST", body: JSON.stringify({ companyId }) });
      onReady();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that company.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl px-4 py-10">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll Services</p>
        <button
          type="button"
          className="min-h-11 shrink-0 rounded-full border border-line px-4 text-sm text-pine-deep"
          onClick={() => {
            void fetch("/api/auth/logout", { method: "POST" }).then(() => {
              window.location.href = "/signin";
            });
          }}
        >
          Sign out
        </button>
      </div>
      <h1 className="mt-2 font-display text-4xl text-pine-deep">
        {access.firm ? "Client companies" : "Create your company"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        {access.firm
          ? "Your firm stays linked as the payroll specialist. Each client keeps ownership of their own company."
          : "Your company account stays separate. Staff sign in with their own account, and the email on that sign-in opens their records."}
      </p>
      {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
      {access.firm && companies.length > 0 ? (
        <div className="mt-5 grid gap-2">
          {companies.map((company) => (
            <button
              key={company.id}
              type="button"
              className="rounded-2xl border border-line bg-white px-4 py-3 text-left"
              onClick={() => void openCompany(company.id)}
            >
              {company.name}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="mt-5 grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createCompany();
        }}
      >
        <Field label="Company name">
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <IndustrySelect value={industry} onChange={setIndustry} />
        <PayScheduleSelect value={paySchedule} onChange={setPaySchedule} />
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
        <Field label="Timezone">
          <input className={inputClass} value={timezone} onChange={(event) => setTimezone(event.target.value)} />
        </Field>
        {access.firm ? (
          <Field label="Company owner email">
            <input className={inputClass} type="email" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} />
          </Field>
        ) : null}
        <Button type="submit" disabled={saving}>
          {access.firm ? "Add client company" : "Create company"}
        </Button>
      </form>
    </section>
  );
}

export function canRunPayroll(access: Access): boolean {
  return access.role === "admin" || access.role === "specialist";
}

export function canManageHiring(access: Access): boolean {
  return canRunPayroll(access) || access.role === "manager";
}

export function useAccess(): Access {
  const access = useContext(AccessContext);
  if (!access) {
    return {
      role: "employee",
      level: "staff",
      firm: false,
      employeeId: null,
      companyId: null,
      companyName: "",
      name: "",
      email: "",
      linked: false,
      emailVerified: false,
      superAdmin: false,
      billingActive: false,
      billingConfigured: false,
      billingMessage: null,
    };
  }
  return access;
}

export function ManagerOnly({ children }: { children: React.ReactNode }) {
  const access = useAccess();
  if (!canRunPayroll(access)) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">Company admin only</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Payroll, pay rates, bank details, and tax filings stay with the company admin and the payroll specialist. Managers approve timesheets and PTO. Employees see their own records.
        </p>
      </section>
    );
  }
  return children;
}
