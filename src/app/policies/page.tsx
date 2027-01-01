"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Policy } from "@/lib/types";
import { useAccess } from "@/components/AccessProvider";
import { DocumentDesk } from "@/components/DocumentDesk";
import { HrDocumentsPanel } from "@/components/HrDocumentsPanel";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal, PageHeader } from "@/components/ui";

const CATEGORIES = ["Handbook", "Attendance", "PTO", "Safety", "Conduct", "Payroll", "Onboarding", "Forms"];

type Draft = {
  id?: number;
  title: string;
  category: string;
  summary: string;
  body: string;
};

export default function PoliciesPage() {
  const manager = useAccess().level === "manager";
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Policy | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await api<{ policies: Policy[] }>("/api/policies");
      setPolicies(result.policies);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load policies.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const categories = useMemo(() => {
    const found = new Set([...CATEGORIES, ...policies.map((policy) => policy.category)]);
    return [...found];
  }, [policies]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return policies.filter((policy) => {
      const matchesCategory = category === "all" || policy.category === category;
      const haystack = `${policy.title} ${policy.summary} ${policy.body} ${policy.category}`.toLowerCase();
      return matchesCategory && (needle === "" || haystack.includes(needle));
    });
  }, [policies, query, category]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      if (draft.id) {
        await api(`/api/policies/${draft.id}`, { method: "PATCH", body: JSON.stringify(draft) });
      } else {
        await api("/api/policies", { method: "POST", body: JSON.stringify(draft) });
      }
      setDraft(null);
      setOpen(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the policy.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="HR materials"
        title="Policies and forms"
        description="Handbooks, attendance, PTO, safety, conduct, payroll, onboarding, and workplace forms."
        actions={
          manager ? (
            <Button
              onClick={() =>
                setDraft({ title: "", category: "Handbook", summary: "", body: "" })
              }
            >
              <Plus size={16} />
              Add document
            </Button>
          ) : null
        }
      />
      <ErrorBanner message={error} />
      <DocumentDesk category="handbook" canUpload={manager} />

      <div className="mb-4 grid gap-3">
        <label className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search policies, checklists, and forms"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${category === "all" ? "bg-pine text-white" : "border border-line bg-card"}`}
          >
            All
          </button>
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${category === item ? "bg-pine text-white" : "border border-line bg-card"}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3">
        {visible.map((policy) => (
          <button
            key={policy.id}
            type="button"
            onClick={() => setOpen(policy)}
            className="rounded-3xl border border-line bg-card p-4 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-2xl text-pine-deep">{policy.title}</h2>
              <Badge tone="pine">{policy.category}</Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted">{policy.summary}</p>
          </button>
        ))}
        {visible.length === 0 ? (
          <p className="rounded-3xl border border-line bg-card p-6 text-sm text-muted">No documents match that search.</p>
        ) : null}
      </div>

      {open ? (
        <Modal title={open.title} onClose={() => setOpen(null)}>
          <Badge tone="pine">{open.category}</Badge>
          <p className="mt-3 text-sm leading-6 text-muted">{open.summary}</p>
          <div className="mt-4 whitespace-pre-wrap text-sm leading-7 text-ink">{open.body}</div>
          {manager ? (
            <div className="mt-5">
              <Button
                variant="secondary"
                onClick={() =>
                  setDraft({
                    id: open.id,
                    title: open.title,
                    category: open.category,
                    summary: open.summary,
                    body: open.body,
                  })
                }
              >
                Edit document
              </Button>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {manager ? <HrDocumentsPanel mode="manager" /> : null}

      {draft ? (
        <Modal title={draft.id ? "Edit document" : "Add document"} onClose={() => setDraft(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Field label="Title">
              <input className={inputClass} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </Field>
            <Field label="Category">
              <input
                className={inputClass}
                list="policy-categories"
                value={draft.category}
                onChange={(event) => setDraft({ ...draft, category: event.target.value })}
              />
              <datalist id="policy-categories">
                {categories.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>
            <Field label="Summary">
              <input className={inputClass} value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} />
            </Field>
            <Field label="Body">
              <textarea
                className={`${inputClass} min-h-48 py-2`}
                value={draft.body}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })}
              />
            </Field>
            <Button type="submit" disabled={saving}>
              Save document
            </Button>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
