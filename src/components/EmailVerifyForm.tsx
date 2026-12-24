"use client";

import { useState } from "react";
import { Button, Field, controlClass } from "@/components/ui";

export async function redirectAfterVerification() {
  const me = (await fetch("/api/me").then((response) => response.json().catch(() => ({})))) as {
    superAdmin?: boolean;
    companyId?: number | null;
    billingActive?: boolean;
    signedOut?: boolean;
  };
  if (me.signedOut) {
    window.location.href = "/signin";
    return;
  }
  let billingHref = "/billing";
  try {
    const saved = (window.sessionStorage.getItem("blossom-selected-plan") ?? "").toLowerCase();
    if (saved === "starter" || saved === "growth" || saved === "scale") billingHref = `/billing?plan=${saved}`;
  } catch {
    /* sessionStorage can be blocked; fall back to plain Billing. */
  }
  window.location.href = me.superAdmin ? "/admin" : me.companyId && !me.billingActive ? billingHref : "/";
}

export function EmailVerifyForm({
  email,
  previewCode,
  onVerified,
}: {
  email: string;
  previewCode?: string;
  onVerified?: () => void | Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);

  async function verify() {
    setVerifying(true);
    setError("");
    setNotice("");
    if (code.length !== 6) {
      setError("Enter the 6-digit confirmation code from your email.");
      setVerifying(false);
      return;
    }
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!response.ok) {
        if (data.code === "already_verified") {
          await redirectAfterVerification();
          return;
        }
        throw new Error(data.error || "Could not confirm this email.");
      }
      if (onVerified) await onVerified();
      else await redirectAfterVerification();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm this email.");
    } finally {
      setVerifying(false);
    }
  }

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
        previewCode?: string | null;
      };
      if (!response.ok) throw new Error(data.error || "Could not resend the confirmation email.");
      if (data.mailStatus === "failed") {
        throw new Error("The confirmation email could not be delivered. Try again in a few minutes.");
      }
      if (data.previewUrl || data.previewCode) {
        setNotice(
          `Confirmation email saved for preview.${data.previewCode ? ` Use code ${data.previewCode}.` : ""}`,
        );
      } else {
        setNotice("Confirmation email sent. Check your inbox and spam folder.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the confirmation email.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-3">
      {previewCode ? <p className="text-sm text-muted">Email is not configured. Use code {previewCode}.</p> : null}
      <Field label="6-digit confirmation code">
        <input
          className={controlClass(Boolean(error))}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          pattern="[0-9]*"
          placeholder="123456"
          aria-label="6-digit confirmation code"
        />
      </Field>
      {error ? (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-sm font-medium text-green-700">{notice}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={verifying}
          onClick={() => {
            void verify();
          }}
        >
          {verifying ? "Verifying…" : "Verify email"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={sending}
          onClick={() => {
            void resend();
          }}
        >
          {sending ? "Sending…" : "Resend confirmation email"}
        </Button>
      </div>
    </div>
  );
}
