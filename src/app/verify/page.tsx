"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { redirectAfterVerification } from "@/components/EmailVerifyForm";
import { Button } from "@/components/ui";

export default function VerifyPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const nextToken = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(nextToken);
    void fetch("/api/me")
      .then((response) => response.json().catch(() => ({})))
      .then((data: { emailVerified?: boolean; signedOut?: boolean }) => {
        if (!data.signedOut && data.emailVerified) {
          void redirectAfterVerification();
          return;
        }
        setReady(true);
      })
      .catch(() => setReady(true));
  }, []);

  async function confirm() {
    setConfirming(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        const me = (await fetch("/api/me").then((result) => result.json().catch(() => ({})))) as {
          emailVerified?: boolean;
          signedOut?: boolean;
        };
        if (!me.signedOut && me.emailVerified) {
          await redirectAfterVerification();
          return;
        }
        throw new Error(data.error || "That confirmation link is invalid or expired.");
      }
      await redirectAfterVerification();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That confirmation link is invalid or expired.");
    } finally {
      setConfirming(false);
    }
  }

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
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">Confirm your email</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            Tap Confirm my email to finish opening payroll. This extra step keeps the confirmation valid until you are ready.
          </p>
          {error ? (
            <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </p>
          ) : null}
          <div className="mt-6 grid gap-3">
            <Button
              type="button"
              className="w-full"
              disabled={!ready || confirming || !token}
              onClick={() => {
                void confirm();
              }}
            >
              {confirming ? "Confirming…" : "Confirm my email"}
            </Button>
            <Link href="/signin" className="text-center text-sm text-pine">
              Already confirmed? Sign in
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
