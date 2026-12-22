"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-md rounded-[2rem] border border-line bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep">Reset password</h1>
        <p className="mt-3 text-sm leading-6 text-muted">Choose a new password. Completing a reset signs out every existing session. If two-factor authentication is on, you will enter a code the next time you sign in.</p>
        {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
        {notice ? <p className="mt-3 text-sm text-muted">{notice}</p> : null}
        <form
          className="mt-5 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const token = new URLSearchParams(window.location.search).get("token") ?? "";
            void fetch("/api/auth/reset-password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ token, password }),
            })
              .then(async (response) => {
                const data = (await response.json().catch(() => ({}))) as { error?: string; needs2fa?: boolean };
                if (!response.ok) throw new Error(data.error || "Could not reset the password.");
                setNotice(data.needs2fa ? "Password updated. Sign in and enter your two-factor code." : "Password updated. Sign in with the new password.");
                setError("");
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not reset the password."));
          }}
        >
          <Field label="New password">
            <input className={inputClass} type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </Field>
          <Button type="submit">Save new password</Button>
        </form>
        <Link href="/signin" className="mt-4 inline-block text-sm text-pine">Back to sign in</Link>
      </section>
    </main>
  );
}
