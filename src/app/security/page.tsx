"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { api } from "@/lib/api";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

type ProxyDesk = {
  actingAs: { name: string; employeeId: number; role: string; scopeNote: string } | null;
  targets: Array<{ employeeId: number; name: string; role: string; scopeNote: string }>;
};

export default function SecurityPage() {
  const access = useAccess();
  const employeeView = access.role === "employee";
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [secret, setSecret] = useState("");
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [proxy, setProxy] = useState<ProxyDesk | null>(null);
  const [legal, setLegal] = useState<{
    termsVersion: string;
    privacyVersion: string;
    terms: { version: string; acceptedAt: string; current: boolean } | null;
    privacy: { version: string; acceptedAt: string; current: boolean } | null;
  } | null>(null);

  async function load() {
    try {
      const result = await api<{ totpEnabled: boolean; emailEnabled: boolean }>("/api/auth/2fa");
      setTotpEnabled(result.totpEnabled);
      setEmailEnabled(result.emailEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load security settings.");
    }
  }

  useEffect(() => {
    void load();
    api<ProxyDesk>("/api/proxy")
      .then(setProxy)
      .catch(() => setProxy({ actingAs: null, targets: [] }));
    api<NonNullable<typeof legal>>("/api/legal-acceptance")
      .then(setLegal)
      .catch(() => setLegal(null));
  }, []);

  return (
    <div className="grid gap-4">
      <PageHeader
        eyebrow={employeeView ? "My Security" : "Security"}
        title={employeeView ? "My Security" : "Two-factor authentication"}
        description={
          employeeView
            ? "Your login, session, two-factor settings, and any proxy access a company admin granted you."
            : "Protect payroll and bank details with an authenticator app, email codes, and backup recovery codes."
        }
      />
      <ErrorBanner message={error} />
      {notice ? <p className="rounded-3xl border border-line bg-card p-4 text-sm">{notice}</p> : null}
      {employeeView ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Account</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">{access.name}</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-paper px-3.5 py-3">
              <dt className="text-xs uppercase tracking-wide text-muted">Login email</dt>
              <dd className="mt-1 text-sm font-semibold text-pine-deep break-all">{access.email}</dd>
            </div>
            <div className="rounded-2xl bg-paper px-3.5 py-3">
              <dt className="text-xs uppercase tracking-wide text-muted">Email status</dt>
              <dd className="mt-1 text-sm font-semibold text-pine-deep">{access.emailVerified ? "Verified" : "Needs confirmation"}</dd>
            </div>
            <div className="rounded-2xl bg-paper px-3.5 py-3">
              <dt className="text-xs uppercase tracking-wide text-muted">Session</dt>
              <dd className="mt-1 text-sm font-semibold text-pine-deep">Signed in to {access.companyName || "this company"}</dd>
            </div>
            <div className="rounded-2xl bg-paper px-3.5 py-3">
              <dt className="text-xs uppercase tracking-wide text-muted">Password</dt>
              <dd className="mt-1 text-sm font-semibold text-pine-deep">
                <Link href="/forgot-password" className="text-pine">
                  Reset password
                </Link>
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
      {employeeView ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Proxy and delegates</p>
              <h2 className="mt-1 font-display text-2xl text-pine-deep">Delegate status</h2>
            </div>
            <Badge tone={access.proxy || (proxy?.targets.length ?? 0) > 0 ? "pine" : "neutral"}>
              {access.proxy ? "Acting as another user" : (proxy?.targets.length ?? 0) > 0 ? "Proxy grant active" : "No proxy grant"}
            </Badge>
          </div>
          {access.proxy ? (
            <p className="mt-3 text-sm leading-6 text-muted">
              You are acting as {access.proxy.targetName} ({access.proxy.targetRole}). Use Stop proxying to return to your account.
            </p>
          ) : (proxy?.targets.length ?? 0) > 0 ? (
            <div className="mt-3 grid gap-2">
              <p className="text-sm leading-6 text-muted">A company admin authorized you to become:</p>
              <ul className="grid gap-1 text-sm">
                {proxy?.targets.map((target) => (
                  <li key={target.employeeId}>
                    {target.name} · {target.role}
                    {target.scopeNote ? ` · ${target.scopeNote}` : ""}
                  </li>
                ))}
              </ul>
              <Link href="/maintenance/proxy" className="inline-flex min-h-11 items-center text-sm font-medium text-pine">
                Open Become another user
              </Link>
            </div>
          ) : (
            <p className="mt-3 text-sm leading-6 text-muted">
              No proxy grant is on your account. A company admin must authorize proxy access before you can become another user.
            </p>
          )}
        </section>
      ) : null}
      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Legal acceptance</p>
        <h2 className="mt-1 font-display text-2xl text-pine-deep">Terms and Privacy</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-paper px-3.5 py-3">
            <dt className="text-xs uppercase tracking-wide text-muted">Terms of Service</dt>
            <dd className="mt-1 text-sm font-semibold text-pine-deep">
              {legal?.terms ? `${legal.terms.version} · ${legal.terms.acceptedAt}` : "Not recorded"}
            </dd>
          </div>
          <div className="rounded-2xl bg-paper px-3.5 py-3">
            <dt className="text-xs uppercase tracking-wide text-muted">Privacy Policy</dt>
            <dd className="mt-1 text-sm font-semibold text-pine-deep">
              {legal?.privacy ? `${legal.privacy.version} · ${legal.privacy.acceptedAt}` : "Not recorded"}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-muted">
          Current versions: Terms {legal?.termsVersion ?? "—"} and Privacy {legal?.privacyVersion ?? "—"}.
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link href="/terms" className="font-medium text-pine">Open Terms of Service</Link>
          <Link href="/privacy" className="font-medium text-pine">Open Privacy Policy</Link>
        </div>
        {legal && (!legal.terms?.current || !legal.privacy?.current) ? (
          <Button
            className="mt-3"
            onClick={() => {
              void api("/api/legal-acceptance", { method: "POST", body: JSON.stringify({ termsAccepted: true }) })
                .then(() => api<NonNullable<typeof legal>>("/api/legal-acceptance"))
                .then(setLegal)
                .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not record legal acceptance."));
            }}
          >
            Accept current Terms and Privacy Policy
          </Button>
        ) : null}
      </section>
      <section className="grid gap-4 rounded-3xl border border-line bg-card p-4">
        {employeeView ? <h2 className="font-display text-2xl text-pine-deep">Two-factor authentication</h2> : null}
        <p className="text-sm">Authenticator app: {totpEnabled ? "On" : "Off"}</p>
        <p className="text-sm">Email codes: {emailEnabled ? "On" : "Off"}</p>
        <Button
          onClick={() => {
            void api<{ secret: string; url: string }>("/api/auth/2fa", {
              method: "POST",
              body: JSON.stringify({ action: "begin-totp" }),
            })
              .then((result) => {
                setSecret(result.secret);
                setUrl(result.url);
                setNotice("Add this secret to your authenticator app, then enter the 6-digit code.");
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not start authenticator setup."));
          }}
        >
          Set up authenticator app
        </Button>
        {secret ? (
          <div className="grid gap-2">
            <p className="break-all text-sm">Secret: {secret}</p>
            <p className="break-all text-xs text-muted">{url}</p>
            <Field label="Authenticator code">
              <input className={inputClass} value={code} onChange={(event) => setCode(event.target.value)} />
            </Field>
            <Button
              onClick={() => {
                void api<{ backupCodes: string[] }>("/api/auth/2fa", {
                  method: "POST",
                  body: JSON.stringify({ action: "confirm-totp", code }),
                })
                  .then((result) => {
                    setBackupCodes(result.backupCodes);
                    setNotice("Authenticator app is on. Store the backup codes somewhere safe.");
                    void load();
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not confirm that code."));
              }}
            >
              Confirm authenticator
            </Button>
          </div>
        ) : null}
        {backupCodes.length > 0 ? (
          <ul className="grid gap-1 text-sm">
            {backupCodes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        <Button
          variant="secondary"
          onClick={() => {
            void api("/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "enable-email" }) })
              .then(() => {
                setNotice("Email one-time codes are on.");
                void load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not enable email codes."));
          }}
        >
          Enable email codes
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            void api("/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "disable" }) })
              .then(() => {
                setNotice("Two-factor authentication is off.");
                void load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not turn off two-factor authentication."));
          }}
        >
          Turn off two-factor authentication
        </Button>
      </section>
    </div>
  );
}
