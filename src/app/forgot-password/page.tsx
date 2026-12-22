"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-md rounded-[2rem] border border-line bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep">Forgot password</h1>
        <p className="mt-3 text-sm leading-6 text-muted">Enter the email on your account. If it matches, we send a reset link that expires in 2 hours.</p>
        {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
        {notice ? <p className="mt-3 text-sm text-muted">{notice}</p> : null}
        {previewUrl ? (
          <p className="mt-3 break-all text-sm">
            Email is not configured on this host. Use this reset link: <a className="text-pine underline" href={previewUrl}>{previewUrl}</a>
          </p>
        ) : null}
        <form
          className="mt-5 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void fetch("/api/auth/forgot-password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ email }),
            })
              .then(async (response) => {
                const data = (await response.json().catch(() => ({}))) as { error?: string; previewUrl?: string | null };
                if (!response.ok) throw new Error(data.error || "Could not start a password reset.");
                setNotice("If that email has an account, a reset link is on its way.");
                setPreviewUrl(data.previewUrl ?? "");
                setError("");
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not start a password reset."));
          }}
        >
          <Field label="Email">
            <input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <Button type="submit">Send reset link</Button>
        </form>
        <Link href="/signin" className="mt-4 inline-block text-sm text-pine">Back to sign in</Link>
      </section>
    </main>
  );
}
