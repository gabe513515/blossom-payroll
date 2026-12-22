"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";

const ERRORS: Record<string, string> = {
  not_configured: "Google sign-in is not set up yet. Use email and password, or try Google again after it is configured.",
  denied: "Google sign-in was cancelled.",
  state: "That sign-in link expired. Start again from this page.",
  google: "Google could not confirm this account. Use a Google account with a verified email.",
  verify: "That confirmation link is invalid or expired.",
};

export function SignInScreen({ initialMode = "signin" }: { initialMode?: "signin" | "signup" }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setError(ERRORS[params.get("error") ?? ""] ?? "");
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
      const response = await fetch(mode === "signup" ? "/api/auth/signup" : "/api/auth/signin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password } : { email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not sign in.");
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSaving(false);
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
          <Link href="/" className="mt-5 inline-block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</Link>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">{mode === "signup" ? "Create account" : "Sign in"}</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            Sign in with email and password, or with Google. New employers can create an account and set up a company. Staff use the email on their invite or employee record.
          </p>
          {error ? <p className="mt-4 text-sm text-alert">{error}</p> : null}
          {notice ? <p className="mt-4 text-sm leading-6 text-muted">{notice}</p> : null}
          <form
            className="mt-5 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {mode === "signup" ? (
              <Field label="Name">
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
              </Field>
            ) : null}
            <Field label="Email">
              <input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </Field>
            <Field label="Password">
              <input
                className={inputClass}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </Field>
            {mode === "signup" ? <p className="text-xs text-muted">Use at least 10 characters.</p> : null}
            <Button type="submit" disabled={saving}>
              {mode === "signup" ? "Create account" : "Sign in"}
            </Button>
          </form>
          <button
            type="button"
            className="mt-3 text-sm text-pine"
            onClick={() => {
              setMode(mode === "signup" ? "signin" : "signup");
              setError("");
              setNotice("");
            }}
          >
            {mode === "signup" ? "Already have an account? Sign in" : "Need an account? Create one"}
          </button>
          {configured === false ? (
            <p className="mt-4 rounded-2xl bg-paper px-4 py-3 text-sm leading-6 text-muted">
              Google sign-in is not configured yet. Email and password still work.
            </p>
          ) : null}
          <a
            href={configured ? "/api/auth/google" : undefined}
            aria-disabled={!configured}
            className={`mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-full px-4 text-sm font-medium ${
              configured ? "border border-line bg-white text-ink hover:bg-paper" : "pointer-events-none bg-line text-muted"
            }`}
          >
            Sign in with Google
          </a>
        </div>
      </section>
    </main>
  );
}
