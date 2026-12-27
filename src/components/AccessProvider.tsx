"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { SignInScreen } from "@/components/SignInScreen";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { isPayFrequency } from "@/lib/pay-schedule";
import { EmailVerifyForm } from "@/components/EmailVerifyForm";
import { UseCurrentLocationButton } from "@/components/UseCurrentLocationButton";
import { Button, Field, inputClass } from "@/components/ui";
import type { IndustryId } from "@/lib/industries";
import { canRenderWithoutAccessCheck } from "@/lib/public-paths";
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
  proxy?: {
    grantId: number;
    actorEmployeeId: number | null;
    actorName: string;
    targetEmployeeId: number;
    targetName: string;
    targetRole: string;
    scopeNote: string;
  } | null;
  superAdmin: boolean;
  adminViewMode?: "admin" | "manager" | "employee" | "public";
  billingActive: boolean;
  billingConfigured: boolean;
  billingMessage: string | null;
};

const AccessContext = createContext<Access | null>(null);

function isPublicPath(pathname: string): boolean {
  return canRenderWithoutAccessCheck(pathname);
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
    if (pathname === "/verify") return children;
    return <ConfirmEmailGate email={access.email} />;
  }
  if (access.superAdmin) {
    const onAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
    const viewMode = access.adminViewMode ?? "admin";
    if (onAdmin) {
      return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
    }
    if (viewMode === "admin") {
      if (typeof window !== "undefined") window.location.replace("/admin");
      return <p className="px-4 py-8 text-sm text-muted">Opening Super Admin…</p>;
    }
    if (viewMode === "public") {
      if (!isPublicPath(pathname)) {
        if (typeof window !== "undefined") window.location.replace("/");
        return <p className="px-4 py-8 text-sm text-muted">Opening Public Site…</p>;
      }
      return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
    }
    return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
  }
  const onTemplates = pathname === "/templates" || pathname.startsWith("/templates/") || pathname === "/compare" || pathname === "/trust" || pathname === "/calculator";
  if (access.companyId == null && !onTemplates && pathname !== "/employee") {
    return <EmployeeAccountGate access={access} onReady={() => void load()} />;
  }
  if (!access.billingActive && !onTemplates) {
    const owner = access.role === "admin" || access.firm;
    if (!owner) {
      // Employees and managers never see employer billing or company setup.
      return <EmployeeBillingPaused access={access} />;
    }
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
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4">
      <section className="w-full max-w-md rounded-[2rem] border border-line bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep">Confirm your email</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          {email} is signed in, but this email is not confirmed yet. Enter the 6-digit code from your email, or tap Confirm my email in that message. If this address is already on a company record, the company admin or payroll specialist can also confirm the account.
        </p>
        <div className="mt-5">
          <EmailVerifyForm email={email} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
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

function signOutTo(path: string) {
  void fetch("/api/auth/logout", { method: "POST" }).then(() => {
    window.location.href = path;
  });
}

function EmployeeAccountGate({ access, onReady }: { access: Access; onReady: () => void }) {
  const [employer, setEmployer] = useState(false);
  useEffect(() => {
    if (access.firm) return;
    try {
      const pending =
        window.localStorage.getItem("blossom-pending-company") ?? window.sessionStorage.getItem("blossom-pending-company");
      if (pending) setEmployer(true);
    } catch {
      /* ignore */
    }
  }, [access.firm]);
  if (employer || access.firm) return <CompanySetup access={access} onReady={onReady} />;
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-xl rounded-[2rem] border border-line bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Portal</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep sm:text-4xl">Your employee account is not linked yet</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          You are signed in as <strong>{access.email}</strong>, but this email is not connected to an employer on Blossom Payroll yet.
          Employees never create a company. Ask your employer to add this exact email to your employee record or send you an invite, then sign in again.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white"
            onClick={() => onReady()}
          >
            Check again
          </button>
          <a href="tel:4329945563" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
            Call 432-994-5563
          </a>
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep"
            onClick={() => signOutTo("/employee")}
          >
            Sign out
          </button>
        </div>
        <p className="mt-6 text-sm leading-6 text-muted">
          Own a business and want to run payroll?{" "}
          <button type="button" className="font-medium text-pine-deep underline" onClick={() => setEmployer(true)}>
            I am an employer, create my company
          </button>
        </p>
      </section>
    </main>
  );
}

function EmployeeBillingPaused({ access }: { access: Access }) {
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-xl rounded-[2rem] border border-line bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Portal</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep sm:text-4xl">Your Employee Portal is paused</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          {access.companyName || "Your employer"} does not have an active Blossom Payroll subscription right now, so the Employee Portal is paused.
          Please ask your employer. You do not need to create a company or pay anything.
        </p>
        <button
          type="button"
          className="mt-5 inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep"
          onClick={() => signOutTo("/employee")}
        >
          Sign out
        </button>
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
      const pending = window.localStorage.getItem("blossom-pending-company") ?? window.sessionStorage.getItem("blossom-pending-company");
      const pendingIndustry = window.localStorage.getItem("blossom-pending-industry") ?? window.sessionStorage.getItem("blossom-pending-industry");
      const pendingSchedule = window.localStorage.getItem("blossom-pending-schedule") ?? window.sessionStorage.getItem("blossom-pending-schedule");
      if (pending) {
        setName(pending);
        window.localStorage.removeItem("blossom-pending-company");
        window.sessionStorage.removeItem("blossom-pending-company");
      }
      if (pendingIndustry) {
        setIndustry(pendingIndustry as IndustryId);
        window.localStorage.removeItem("blossom-pending-industry");
        window.sessionStorage.removeItem("blossom-pending-industry");
      }
      if (isPayFrequency(pendingSchedule)) {
        setPaySchedule(pendingSchedule);
        window.localStorage.removeItem("blossom-pending-schedule");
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
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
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
          <Field label="Worksite latitude (optional, needed for location check)">
            <input className={inputClass} value={latitude} onChange={(event) => setLatitude(event.target.value)} />
          </Field>
          <Field label="Worksite longitude (optional, needed for location check)">
            <input className={inputClass} value={longitude} onChange={(event) => setLongitude(event.target.value)} />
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
          Payroll, pay rates, bank details, and year-end wage totals stay with the company admin and the payroll specialist. Managers approve timesheets and PTO. Employees see their own records.
        </p>
      </section>
    );
  }
  return children;
}
