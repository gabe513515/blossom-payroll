"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorBanner, Field, inputClass } from "@/components/ui";
import { PublicFooter } from "@/components/PublicFooter";

type Opening = {
  id: number;
  companyName: string;
  slug: string | null;
  title: string;
  departmentName: string;
  summary: string;
};

export default function ApplyPage() {
  const params = useParams<{ openingId: string }>();
  const [opening, setOpening] = useState<Opening | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", notes: "" });

  useEffect(() => {
    fetch(`/api/apply/${params.openingId}`)
      .then(async (response) => {
        const data = (await response.json()) as { opening?: Opening; error?: string };
        if (!response.ok || !data.opening) throw new Error(data.error || "Could not load this job.");
        setOpening(data.opening);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load this job."));
  }, [params.openingId]);

  async function apply() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/apply/${params.openingId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not submit the application.");
      setNotice("Application submitted. You can close this page. The employer will review it in Hiring.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit the application.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-6">
        <Image src="/blossom-logo.jpg" alt="Blossom Payroll" width={48} height={48} className="h-12 w-12 rounded-2xl object-cover" />
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{opening?.companyName ?? "Apply"}</p>
          <h1 className="font-display text-3xl text-pine-deep">{opening?.title ?? "Job application"}</h1>
        </div>
      </header>
      <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-12">
        <ErrorBanner message={error} />
        {notice ? <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep">{notice}</p> : null}
        {opening ? (
          <form
            className="grid gap-3 rounded-3xl border border-line bg-white p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void apply();
            }}
          >
            <p className="text-sm text-muted">
              {opening.departmentName}
              {opening.summary ? ` · ${opening.summary}` : ""}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <input className={inputClass} value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required />
              </Field>
              <Field label="Last name">
                <input className={inputClass} value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required />
              </Field>
            </div>
            <Field label="Email">
              <input className={inputClass} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
            </Field>
            <Field label="Phone">
              <input className={inputClass} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required />
            </Field>
            <Field label="Role or notes">
              <textarea className={`${inputClass} min-h-20 py-2`} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </Field>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting…" : "Submit application"}
            </Button>
            {opening.slug ? (
              <Link href={`/careers/${opening.slug}`} className="text-sm text-pine">
                Back to careers
              </Link>
            ) : null}
          </form>
        ) : null}
      </div>
      <PublicFooter />
    </main>
  );
}
