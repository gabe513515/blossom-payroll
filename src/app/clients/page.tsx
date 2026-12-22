"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ManagerOnly, useAccess } from "@/components/AccessProvider";
import { IndustrySelect } from "@/components/IndustrySelect";
import { PayScheduleSelect } from "@/components/PayScheduleSelect";
import { Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import type { IndustryId } from "@/lib/industries";
import type { PayFrequency } from "@/lib/types";

export default function ClientsPage() {
  const access = useAccess();
  if (!access.firm) return <ManagerOnly>{null}</ManagerOnly>;
  return <ClientsDesk />;
}

function ClientsDesk() {
  const access = useAccess();
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([]);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState<IndustryId | "">("");
  const [paySchedule, setPaySchedule] = useState<PayFrequency>("biweekly");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const result = await api<{ companies: Array<{ id: number; name: string }> }>("/api/companies");
      setCompanies(result.companies);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load client companies.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function openCompany(companyId: number) {
    setSaving(true);
    try {
      await api("/api/firm/active", { method: "POST", body: JSON.stringify({ companyId }) });
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that company.");
      setSaving(false);
    }
  }

  async function createClient() {
    setSaving(true);
    try {
      if (!industry) throw new Error("Choose the company industry.");
      const result = await api<{ company: { name: string }; ownerEmail: string }>("/api/companies", {
        method: "POST",
        body: JSON.stringify({ name, ownerEmail, industry, paySchedule }),
      });
      setNotice(
        `Invite ready for ${result.ownerEmail}. ${result.company.name} keeps ownership. Blossom stays linked as the payroll specialist. They sign in with email and password, or with Google. Confirm the password account before that email opens the company.`,
      );
      setName("");
      setIndustry("");
      setPaySchedule("biweekly");
      setOwnerEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the client company.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Payroll firm"
        title="Client companies"
        description="Each client keeps its own company account. Your firm stays linked as the payroll specialist and can run payroll without taking ownership."
      />
      <ErrorBanner message={error} />
      {notice ? <p className="mb-4 rounded-3xl border border-line bg-card p-4 text-sm leading-6">{notice}</p> : null}
      <div className="mb-4 grid gap-2">
        {companies.map((company) => (
          <button
            key={company.id}
            type="button"
            disabled={saving}
            onClick={() => void openCompany(company.id)}
            className={`rounded-2xl border px-4 py-3 text-left ${
              company.id === access.companyId ? "border-pine bg-white" : "border-line bg-card"
            }`}
          >
            <span className="font-medium">{company.name}</span>
            {company.id === access.companyId ? <span className="mt-1 block text-xs text-muted">Open now</span> : null}
          </button>
        ))}
      </div>
      <form
        className="grid gap-3 rounded-3xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createClient();
        }}
      >
        <h2 className="font-medium">Add a client company</h2>
        <Field label="Company name">
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <IndustrySelect value={industry} onChange={setIndustry} />
        <PayScheduleSelect value={paySchedule} onChange={setPaySchedule} />
        <Field label="Company owner email">
          <input className={inputClass} type="email" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} />
        </Field>
        <Button type="submit" disabled={saving}>
          Create invite
        </Button>
      </form>
    </div>
  );
}
