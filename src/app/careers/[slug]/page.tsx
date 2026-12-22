"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorBanner, Field, inputClass } from "@/components/ui";
import { PublicFooter } from "@/components/PublicFooter";

type Careers = {
  companyName: string;
  slug: string;
  openings: Array<{ id: number; title: string; departmentName: string; payMin: number; payMax: number; summary: string }>;
};

export default function CareersPage() {
  const params = useParams<{ slug: string }>();
  const [careers, setCareers] = useState<Careers | null>(null);
  const [error, setError] = useState("");
  const [openingId, setOpeningId] = useState(0);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", notes: "", role: "" });

  useEffect(() => {
    fetch(`/api/careers/${params.slug}`)
      .then(async (response) => {
        const data = (await response.json()) as Careers & { error?: string };
        if (!response.ok) throw new Error(data.error || "Could not load careers.");
        setCareers(data);
        setOpeningId(data.openings[0]?.id ?? 0);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load careers."));
  }, [params.slug]);

  async function apply() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/careers/${params.slug}/apply`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, openingId }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not submit the application.");
      setNotice("Application submitted. The hiring team will review it and can send an offer letter from Hiring.");
      setForm({ firstName: "", lastName: "", email: "", phone: "", notes: "", role: "" });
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Careers</p>
          <h1 className="font-display text-3xl text-pine-deep">{careers?.companyName ?? "Open roles"}</h1>
        </div>
      </header>
      <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-12">
        <ErrorBanner message={error} />
        {notice ? <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep">{notice}</p> : null}
        {(careers?.openings ?? []).map((opening) => (
          <article key={opening.id} className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">{opening.title}</h2>
            <p className="text-sm text-muted">{opening.departmentName}</p>
            <p className="mt-2 text-sm leading-6 text-muted">{opening.summary}</p>
            <Link href={`/apply/${opening.id}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
              Apply for {opening.title}
            </Link>
          </article>
        ))}
        {careers && careers.openings.length === 0 ? <p className="text-sm text-muted">No open roles right now.</p> : null}
        {careers && careers.openings.length > 0 ? (
          <form
            className="grid gap-3 rounded-3xl border border-line bg-white p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void apply();
            }}
          >
            <h2 className="font-display text-2xl text-pine-deep">Apply</h2>
            <Field label="Opening">
              <select className={inputClass} value={openingId} onChange={(event) => setOpeningId(Number(event.target.value))}>
                {careers.openings.map((opening) => (
                  <option key={opening.id} value={opening.id}>
                    {opening.title}
                  </option>
                ))}
              </select>
            </Field>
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
              <textarea className={`${inputClass} min-h-20 py-2`} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value, role: event.target.value })} />
            </Field>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting…" : "Submit application"}
            </Button>
          </form>
        ) : null}
      </div>
      <PublicFooter />
    </main>
  );
}
