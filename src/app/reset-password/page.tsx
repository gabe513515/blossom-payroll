"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AuthErrorAlert, Button, Field, FieldError, controlClass } from "@/components/ui";
import { firstFieldErrorMessage, passwordLengthHint, validateNewPasswordForm } from "@/lib/auth-form";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const passwordRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const passwordHint = passwordLengthHint(password);

  function showFormError(message: string, field?: string) {
    setError(message);
    window.requestAnimationFrame(() => {
      (field === "password" ? passwordRef.current : bannerRef.current)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10">
      <section className="w-full max-w-md rounded-[2rem] border border-line bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep">Reset password</h1>
        <p className="mt-3 text-sm leading-6 text-muted">Choose a new password. Completing a reset signs out every existing session. If two-factor authentication is on, you will enter a code the next time you sign in.</p>
        <form
          className="mt-5 grid gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setNotice("");
            const nextErrors = validateNewPasswordForm({ password });
            setFieldErrors(nextErrors);
            const message = firstFieldErrorMessage(nextErrors, ["password"]);
            if (message) {
              showFormError(message, "password");
              return;
            }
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
              .catch((err: unknown) => showFormError(err instanceof Error ? err.message : "Could not reset the password."));
          }}
        >
          <div ref={passwordRef}>
            <Field label="New password">
              <input
                className={controlClass(Boolean(fieldErrors.password))}
                type="password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                  setFieldErrors((current) => {
                    if (!current.password) return current;
                    const next = { ...current };
                    delete next.password;
                    return next;
                  });
                }}
                required
                aria-invalid={Boolean(fieldErrors.password)}
              />
              <FieldError message={fieldErrors.password} />
            </Field>
            <p className={`mt-1 text-xs font-medium ${passwordHint.ok ? "text-green-600" : "text-red-600"}`}>
              {passwordHint.text}
            </p>
          </div>
          <div ref={bannerRef} className="grid gap-3">
            {error ? <AuthErrorAlert message={error} /> : null}
            {notice ? <p className="rounded-xl border border-line bg-paper px-4 py-3 text-sm leading-6 text-ink">{notice}</p> : null}
          </div>
          <Button type="submit">Save new password</Button>
        </form>
        <Link href="/signin" className="mt-4 inline-block text-sm text-pine">Back to sign in</Link>
      </section>
    </main>
  );
}
