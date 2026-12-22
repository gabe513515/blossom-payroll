"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

export default function SecurityPage() {
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [secret, setSecret] = useState("");
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Security"
        title="Two-factor authentication"
        description="Protect payroll and bank details with an authenticator app, email codes, and backup recovery codes."
      />
      <ErrorBanner message={error} />
      {notice ? <p className="mb-4 rounded-3xl border border-line bg-card p-4 text-sm">{notice}</p> : null}
      <section className="grid gap-4 rounded-3xl border border-line bg-card p-4">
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
