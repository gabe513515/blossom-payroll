"use client";

import { useEffect, useState } from "react";
import { ManagerOnly } from "@/components/AccessProvider";
import { Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import {
  DEFAULT_FX_TO_USD,
  SUPPORTED_CURRENCIES,
  type InternationalContractorRecord,
  type InternationalInvoiceRecord,
  type PayoutCurrency,
  type W8FormType,
} from "@/lib/international-contractors-shared";

export default function InternationalContractorsPage() {
  return (
    <ManagerOnly>
      <InternationalContractorsDesk />
    </ManagerOnly>
  );
}

function InternationalContractorsDesk() {
  const [contractors, setContractors] = useState<InternationalContractorRecord[]>([]);
  const [invoices, setInvoices] = useState<InternationalInvoiceRecord[]>([]);
  const [ledger, setLedger] = useState({
    totalSubmittedUsd: 0,
    totalApprovedUsd: 0,
    totalPaidUsd: 0,
    byCurrency: {} as Record<string, { foreignTotal: number; usdTotal: number; count: number }>,
  });

  // Contractor form
  const [fullName, setFullName] = useState("");
  const [formType, setFormType] = useState<W8FormType>("W-8BEN");
  const [entityName, setEntityName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("CA");
  const [taxResidencyCountry, setTaxResidencyCountry] = useState("Canada");
  const [foreignTin, setForeignTin] = useState("");
  const [payoutCurrency, setPayoutCurrency] = useState<PayoutCurrency>("CAD");
  const [swiftBic, setSwiftBic] = useState("");
  const [ibanOrAccount, setIbanOrAccount] = useState("");
  const [w8SignedBy, setW8SignedBy] = useState("");

  // Invoice form
  const [invContractorId, setInvContractorId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invCurrency, setInvCurrency] = useState<PayoutCurrency>("EUR");
  const [amountForeign, setAmountForeign] = useState("");
  const [invDescription, setInvDescription] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    try {
      const res = await api<{
        contractors: InternationalContractorRecord[];
        invoices: InternationalInvoiceRecord[];
        ledgerSummary: typeof ledger;
      }>("/api/contractors/international");
      setContractors(res.contractors);
      setInvoices(res.invoices);
      setLedger(res.ledgerSummary);
      if (!invContractorId && res.contractors[0]) {
        setInvContractorId(String(res.contractors[0].id));
        setInvCurrency(res.contractors[0].payoutCurrency);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load international contractors.");
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addContractor() {
    setBusy(true);
    setError("");
    try {
      await api("/api/contractors/international", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          formType,
          entityName,
          email,
          countryCode,
          taxResidencyCountry,
          foreignTin,
          payoutCurrency,
          swiftBic,
          ibanOrAccount,
          w8SignedBy,
        }),
      });
      setFullName("");
      setEntityName("");
      setEmail("");
      setForeignTin("");
      setSwiftBic("");
      setIbanOrAccount("");
      setW8SignedBy("");
      setNotice("International contractor added with encrypted W-8 and banking details.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add contractor.");
    } finally {
      setBusy(false);
    }
  }

  async function submitInvoice() {
    setBusy(true);
    setError("");
    try {
      await api("/api/contractors/international/invoices", {
        method: "POST",
        body: JSON.stringify({
          contractorId: Number(invContractorId),
          invoiceNumber,
          currency: invCurrency,
          amountForeign: Number(amountForeign),
          description: invDescription,
        }),
      });
      setInvoiceNumber("");
      setAmountForeign("");
      setInvDescription("");
      setNotice("Multi-currency invoice logged with USD ledger equivalent.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit invoice.");
    } finally {
      setBusy(false);
    }
  }

  async function setInvoiceStatus(invoiceId: number, status: "approved" | "paid" | "rejected") {
    setBusy(true);
    try {
      const res = await api<{
        invoices: InternationalInvoiceRecord[];
        ledgerSummary: typeof ledger;
      }>("/api/contractors/international/invoices", {
        method: "PATCH",
        body: JSON.stringify({ invoiceId, status }),
      });
      setInvoices(res.invoices);
      setLedger(res.ledgerSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update invoice.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Global Workforce"
        title="International Contractors (W-8BEN / W-8BEN-E) & Multi-Currency Invoices"
        description="Onboard global contractors outside the US with encrypted W-8BEN/W-8BEN-E tax certifications, masked SWIFT/IBAN storage, and multi-currency USD ledger tracking."
      />

      <ErrorBanner message={error} />
      {notice ? (
        <p className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Pending Approval (USD)</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">${ledger.totalSubmittedUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Approved to Pay (USD)</p>
          <p className="mt-1 text-2xl font-bold text-pine-deep">${ledger.totalApprovedUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs uppercase tracking-wider text-muted">Total Paid (USD)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">${ledger.totalPaidUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">Onboard Global Contractor</h2>
          <div className="mt-4 grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Contractor Full Name">
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} placeholder="Mateo Silva" />
              </Field>
              <Field label="IRS W-8 Form Type">
                <select value={formType} onChange={(e) => setFormType(e.target.value as W8FormType)} className={inputClass}>
                  <option value="W-8BEN">W-8BEN (Individual)</option>
                  <option value="W-8BEN-E">W-8BEN-E (Foreign Entity)</option>
                </select>
              </Field>
            </div>
            {formType === "W-8BEN-E" ? (
              <Field label="Foreign Entity Legal Name">
                <input value={entityName} onChange={(e) => setEntityName(e.target.value)} className={inputClass} placeholder="Silva Engineering Ltd" />
              </Field>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Country (ISO-2)">
                <input value={countryCode} onChange={(e) => setCountryCode(e.target.value.toUpperCase())} maxLength={2} className={inputClass} placeholder="CA" />
              </Field>
              <Field label="Tax Residency">
                <input value={taxResidencyCountry} onChange={(e) => setTaxResidencyCountry(e.target.value)} className={inputClass} placeholder="Canada" />
              </Field>
              <Field label="Payout Currency">
                <select value={payoutCurrency} onChange={(e) => setPayoutCurrency(e.target.value as PayoutCurrency)} className={inputClass}>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Email">
                <input value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="mateo@example.com" />
              </Field>
              <Field label="Foreign Tax ID (encrypted)">
                <input value={foreignTin} onChange={(e) => setForeignTin(e.target.value)} className={inputClass} placeholder="Stored AES-256-GCM" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="SWIFT / BIC (encrypted)">
                <input value={swiftBic} onChange={(e) => setSwiftBic(e.target.value)} className={inputClass} placeholder="ROYCCAT2" />
              </Field>
              <Field label="IBAN / Account (encrypted)">
                <input value={ibanOrAccount} onChange={(e) => setIbanOrAccount(e.target.value)} className={inputClass} placeholder="Masked last-4 only" />
              </Field>
            </div>
            <Field label="W-8 Electronic Signature Name">
              <input value={w8SignedBy} onChange={(e) => setW8SignedBy(e.target.value)} className={inputClass} placeholder="Signed name to certify W-8" />
            </Field>
            <Button onClick={addContractor} disabled={busy || !fullName.trim()}>
              Save Global Contractor
            </Button>
          </div>
        </section>

        <section className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">Submit Multi-Currency Invoice</h2>
          <div className="mt-4 grid gap-3">
            <Field label="Contractor">
              <select value={invContractorId} onChange={(e) => setInvContractorId(e.target.value)} className={inputClass}>
                <option value="">Select contractor...</option>
                {contractors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.countryCode} · {c.payoutCurrency})
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Invoice #">
                <input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className={inputClass} placeholder="INV-2026-01" />
              </Field>
              <Field label="Currency">
                <select value={invCurrency} onChange={(e) => setInvCurrency(e.target.value as PayoutCurrency)} className={inputClass}>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c} (~{DEFAULT_FX_TO_USD[c]} USD)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Foreign Amount">
                <input type="number" step="0.01" min="0.01" value={amountForeign} onChange={(e) => setAmountForeign(e.target.value)} className={inputClass} placeholder="2500.00" />
              </Field>
            </div>
            <Field label="Description">
              <input value={invDescription} onChange={(e) => setInvDescription(e.target.value)} className={inputClass} placeholder="Monthly design & engineering retainer" />
            </Field>
            <Button onClick={submitInvoice} disabled={busy || !invContractorId || !invoiceNumber.trim() || !amountForeign}>
              Submit Invoice
            </Button>
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-3xl border border-line bg-white p-6">
        <h2 className="font-display text-xl text-pine-deep">Global Contractors ({contractors.length})</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th className="py-2 pr-3">Name</th>
                <th className="px-2 py-2">Country</th>
                <th className="px-2 py-2">Form / W-8 Status</th>
                <th className="px-2 py-2">Currency</th>
                <th className="px-2 py-2">SWIFT / Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {contractors.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 pr-3 font-medium text-pine-deep">
                    {c.fullName}
                    {c.entityName ? <span className="block text-xs text-muted">{c.entityName}</span> : null}
                  </td>
                  <td className="px-2 py-2.5 text-muted">{c.countryCode} ({c.taxResidencyCountry})</td>
                  <td className="px-2 py-2.5 text-muted">
                    {c.formType} · {c.w8SignedAt ? `Certified (exp ${c.w8ExpiresOn})` : "Pending signature"}
                  </td>
                  <td className="px-2 py-2.5 font-medium text-pine-deep">{c.payoutCurrency}</td>
                  <td className="px-2 py-2.5 font-mono text-xs text-muted">
                    {c.swiftBicMasked || "—"} / {c.ibanOrAccountMasked || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-3xl border border-line bg-white p-6">
        <h2 className="font-display text-xl text-pine-deep">Multi-Currency Invoice Ledger ({invoices.length})</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th className="py-2 pr-3">Invoice</th>
                <th className="px-2 py-2">Contractor</th>
                <th className="px-2 py-2 text-right">Foreign</th>
                <th className="px-2 py-2 text-right">USD Equiv</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2.5 pr-3 font-medium text-pine-deep">{inv.invoiceNumber}</td>
                  <td className="px-2 py-2.5 text-muted">{inv.contractorName}</td>
                  <td className="px-2 py-2.5 text-right">{inv.amountForeign.toFixed(2)} {inv.currency}</td>
                  <td className="px-2 py-2.5 text-right font-semibold text-pine-deep">${inv.amountUsd.toFixed(2)}</td>
                  <td className="px-2 py-2.5 capitalize">{inv.status}</td>
                  <td className="px-2 py-2.5 text-right">
                    <div className="flex justify-end gap-1.5">
                      {inv.status === "submitted" ? (
                        <button type="button" disabled={busy} onClick={() => setInvoiceStatus(inv.id, "approved")} className="rounded-lg bg-pine px-2.5 py-1 text-xs font-semibold text-white">
                          Approve
                        </button>
                      ) : null}
                      {inv.status === "approved" ? (
                        <button type="button" disabled={busy} onClick={() => setInvoiceStatus(inv.id, "paid")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                          Mark Paid
                        </button>
                      ) : null}
                      {inv.status === "submitted" ? (
                        <button type="button" disabled={busy} onClick={() => setInvoiceStatus(inv.id, "rejected")} className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-800">
                          Reject
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
