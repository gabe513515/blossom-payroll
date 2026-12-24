"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api, money } from "@/lib/api";
import { Badge, Button, ErrorBanner, Field, inputClass, Modal } from "@/components/ui";

type Category = "health" | "dental" | "vision" | "retirement" | "pto" | "perk" | "other";

type CustomBenefit = {
  id: number;
  name: string;
  category: Category;
  description: string;
  employerCost: number | null;
  employeeCost: number | null;
  eligibilityNote: string;
  linkUrl: string;
};

const CATEGORIES: { id: Category; label: string }[] = [
  { id: "health", label: "Health" },
  { id: "dental", label: "Dental" },
  { id: "vision", label: "Vision" },
  { id: "retirement", label: "Retirement" },
  { id: "pto", label: "PTO" },
  { id: "perk", label: "Perk" },
  { id: "other", label: "Other" },
];

type Draft = {
  id?: number;
  name: string;
  category: Category;
  description: string;
  employerCost: string;
  employeeCost: string;
  eligibilityNote: string;
  linkUrl: string;
};

const EMPTY: Draft = { name: "", category: "health", description: "", employerCost: "", employeeCost: "", eligibilityNote: "", linkUrl: "" };

function categoryLabel(category: Category) {
  return CATEGORIES.find((item) => item.id === category)?.label ?? "Other";
}

/** Company-defined benefits. Admins can add, edit, and delete; everyone else sees them read-only. */
export function CustomBenefits({ canEdit }: { canEdit: boolean }) {
  const [benefits, setBenefits] = useState<CustomBenefit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await api<{ benefits: CustomBenefit[] }>("/api/custom-benefits");
      setBenefits(result.benefits);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load company benefits.");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const body = JSON.stringify({
        name: draft.name,
        category: draft.category,
        description: draft.description,
        employerCost: draft.employerCost,
        employeeCost: draft.employeeCost,
        eligibilityNote: draft.eligibilityNote,
        linkUrl: draft.linkUrl,
      });
      if (draft.id) await api(`/api/custom-benefits/${draft.id}`, { method: "PATCH", body });
      else await api("/api/custom-benefits", { method: "POST", body });
      setDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the benefit.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(benefit: CustomBenefit) {
    if (!window.confirm(`Delete "${benefit.name}"? Employees will no longer see it.`)) return;
    try {
      await api(`/api/custom-benefits/${benefit.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the benefit.");
    }
  }

  return (
    <section className="mb-5 rounded-3xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Company benefits</h2>
          <p className="mt-1 text-sm text-muted">
            {canEdit
              ? "Add the benefits your company offers. Employees see this list on their Benefits page."
              : "Benefits your employer offers."}
          </p>
        </div>
        {canEdit ? (
          <Button onClick={() => setDraft({ ...EMPTY })}>
            <Plus size={16} />
            Add benefit
          </Button>
        ) : null}
      </div>
      <ErrorBanner message={error} />
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {benefits.map((benefit) => (
          <article key={benefit.id} className="rounded-2xl bg-paper p-3">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-xl text-pine-deep">{benefit.name}</h3>
              <Badge tone="pine">{categoryLabel(benefit.category)}</Badge>
            </div>
            {benefit.description ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink">{benefit.description}</p> : null}
            {benefit.employerCost != null || benefit.employeeCost != null ? (
              <p className="mt-2 text-xs text-muted">
                {benefit.employerCost != null ? `Employer pays ${money(benefit.employerCost)} per pay period` : ""}
                {benefit.employerCost != null && benefit.employeeCost != null ? " · " : ""}
                {benefit.employeeCost != null ? `Employee pays ${money(benefit.employeeCost)} per pay period` : ""}
              </p>
            ) : null}
            {benefit.eligibilityNote ? <p className="mt-1 text-xs text-muted">Eligibility: {benefit.eligibilityNote}</p> : null}
            {benefit.linkUrl ? (
              <a href={benefit.linkUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-pine underline">
                More details
              </a>
            ) : null}
            {canEdit ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() =>
                    setDraft({
                      id: benefit.id,
                      name: benefit.name,
                      category: benefit.category,
                      description: benefit.description,
                      employerCost: benefit.employerCost == null ? "" : String(benefit.employerCost),
                      employeeCost: benefit.employeeCost == null ? "" : String(benefit.employeeCost),
                      eligibilityNote: benefit.eligibilityNote,
                      linkUrl: benefit.linkUrl,
                    })
                  }
                >
                  Edit
                </Button>
                <Button variant="danger" onClick={() => void remove(benefit)}>
                  Delete
                </Button>
              </div>
            ) : null}
          </article>
        ))}
        {loaded && benefits.length === 0 ? (
          <p className="text-sm text-muted">{canEdit ? "No company benefits added yet." : "Your employer has not added any company benefits yet."}</p>
        ) : null}
      </div>
      <p className="mt-3 text-xs text-muted">
        This list is for reference only. Benefit costs here are not taken out of paychecks automatically. Payroll deductions are set up under Company payroll settings.
      </p>

      {draft ? (
        <Modal title={draft.id ? "Edit benefit" : "Add benefit"} onClose={() => setDraft(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Field label="Benefit name">
              <input className={inputClass} value={draft.name} maxLength={120} required onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </Field>
            <Field label="Category">
              <select className={inputClass} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as Category })}>
                {CATEGORIES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Description (optional)">
              <textarea className={`${inputClass} min-h-24 py-2`} value={draft.description} maxLength={2000} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Employer cost per pay period (optional)">
                <input className={inputClass} inputMode="decimal" value={draft.employerCost} onChange={(event) => setDraft({ ...draft, employerCost: event.target.value })} />
              </Field>
              <Field label="Employee cost per pay period (optional)">
                <input className={inputClass} inputMode="decimal" value={draft.employeeCost} onChange={(event) => setDraft({ ...draft, employeeCost: event.target.value })} />
              </Field>
            </div>
            <Field label="Eligibility note (optional)">
              <input className={inputClass} value={draft.eligibilityNote} maxLength={500} onChange={(event) => setDraft({ ...draft, eligibilityNote: event.target.value })} />
            </Field>
            <Field label="Link (optional)">
              <input className={inputClass} type="url" placeholder="https://" value={draft.linkUrl} maxLength={500} onChange={(event) => setDraft({ ...draft, linkUrl: event.target.value })} />
            </Field>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save benefit"}</Button>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
