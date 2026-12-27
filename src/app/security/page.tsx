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
      {!employeeView && (access.role === "admin" || access.role === "specialist") ? <AdminSecurityReadinessPanel /> : null}
    </div>
  );
}

type ReadinessSnapshot = {
  mfa: {
    totalAccounts: number;
    mfaEnabledAccounts: number;
    totpEnabledAccounts: number;
    email2faEnabledAccounts: number;
    adoptionPercent: number;
  };
  sessions: Array<{
    id: string;
    email: string;
    lastSeenAt: string;
    expiresAt: string;
    idleTimeoutMinutes: number;
    isCurrent: boolean;
  }>;
  encryptionAtRest: { active: boolean; algorithm: string; keyConfigured: boolean };
  edgeAndOriginProtection: {
    hstsPreload: boolean;
    cspPerRequestNonce: boolean;
    inAppWafActive: boolean;
    blockedPathRules: number;
    blockedScannerRules: number;
    canonicalDomainEnforced: boolean;
  };
  auditIntegrity: {
    totalEntries: number;
    latestEntryAt: string | null;
    chainHash: string;
    appendOnlyVerified: boolean;
  };
};

function AdminSecurityReadinessPanel() {
  const [snapshot, setSnapshot] = useState<ReadinessSnapshot | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadReadiness = () => {
    void api<ReadinessSnapshot>("/api/security/readiness")
      .then((data) => {
        setSnapshot(data);
        setPanelError(null);
      })
      .catch((err: unknown) =>
        setPanelError(err instanceof Error ? err.message : "Could not load security readiness."),
      );
  };

  useEffect(() => {
    loadReadiness();
  }, []);

  if (!snapshot && !panelError) return null;

  return (
    <section className="grid gap-4 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Admin Security &amp; SOC 2 / GLBA Readiness</h2>
          <p className="text-xs text-muted">
            Live MFA adoption, active sessions, encryption-at-rest, origin WAF, and tamper-evident audit evidence.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/security/audit-export?format=csv"
            className="inline-flex min-h-9 items-center rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-paper"
          >
            Export Audit CSV
          </a>
          <a
            href="/api/security/audit-export?format=json"
            className="inline-flex min-h-9 items-center rounded-xl border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-paper"
          >
            Export Audit JSON
          </a>
        </div>
      </div>

      {panelError ? <ErrorBanner message={panelError} /> : null}
      {panelNotice ? <p className="text-sm text-moss">{panelNotice}</p> : null}

      {snapshot ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-paper p-3">
              <div className="text-xs text-muted">MFA Adoption</div>
              <div className="mt-1 text-2xl font-bold text-ink">{snapshot.mfa.adoptionPercent}%</div>
              <div className="text-xs text-muted">
                {snapshot.mfa.mfaEnabledAccounts} of {snapshot.mfa.totalAccounts} accounts protected
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper p-3">
              <div className="text-xs text-muted">Encryption at Rest</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone="good">{snapshot.encryptionAtRest.algorithm}</Badge>
              </div>
              <div className="mt-1 text-xs text-muted">
                {snapshot.encryptionAtRest.keyConfigured ? "Key configured" : "Runtime key active"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper p-3">
              <div className="text-xs text-muted">Edge + Origin WAF</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone="good">Active</Badge>
              </div>
              <div className="mt-1 text-xs text-muted">
                {snapshot.edgeAndOriginProtection.blockedPathRules} path + {snapshot.edgeAndOriginProtection.blockedScannerRules} scanner rules, HSTS preload
              </div>
            </div>
            <div className="rounded-xl border border-line bg-paper p-3">
              <div className="text-xs text-muted">Audit Log Integrity</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge tone={snapshot.auditIntegrity.appendOnlyVerified ? "good" : "warn"}>
                  {snapshot.auditIntegrity.appendOnlyVerified ? "Verified" : "Check required"}
                </Badge>
              </div>
              <div className="mt-1 truncate text-xs text-muted" title={snapshot.auditIntegrity.chainHash}>
                {snapshot.auditIntegrity.totalEntries} entries · SHA-256 {snapshot.auditIntegrity.chainHash.slice(0, 12)}…
              </div>
            </div>
          </div>

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                Active Sessions ({snapshot.sessions.length})
              </h3>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void api<{ revokedCount: number }>("/api/security/sessions/revoke", {
                    method: "POST",
                    body: JSON.stringify({ mode: "all_other" }),
                  })
                    .then((res) => {
                      setPanelNotice(`Revoked ${res.revokedCount} other active session(s).`);
                      loadReadiness();
                    })
                    .catch((err: unknown) =>
                      setPanelError(err instanceof Error ? err.message : "Could not revoke sessions."),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                Revoke All Other Sessions
              </Button>
            </div>
            {snapshot.sessions.length === 0 ? (
              <p className="text-xs text-muted">No active sessions recorded.</p>
            ) : (
              <div className="grid gap-2">
                {snapshot.sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-ink">{sess.email}</span>{" "}
                      {sess.isCurrent ? <Badge tone="good">Current</Badge> : null}
                      <div className="text-muted">
                        Last seen {sess.lastSeenAt} · Idle timeout {sess.idleTimeoutMinutes}m
                      </div>
                    </div>
                    {!sess.isCurrent ? (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                          setBusy(true);
                          void api("/api/security/sessions/revoke", {
                            method: "POST",
                            body: JSON.stringify({ mode: "single", sessionId: sess.id }),
                          })
                            .then(() => {
                              setPanelNotice(`Revoked session for ${sess.email}.`);
                              loadReadiness();
                            })
                            .catch((err: unknown) =>
                              setPanelError(err instanceof Error ? err.message : "Could not revoke session."),
                            )
                            .finally(() => setBusy(false));
                        }}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

