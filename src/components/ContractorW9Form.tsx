"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type W9 = {
  legalName: string;
  businessName: string;
  taxClassification: string;
  tinType: "ssn" | "ein";
  tinMasked: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  signature: string;
  signedAt: string | null;
};

const CLASSIFICATIONS: Array<[string, string]> = [
  ["individual", "Individual"],
  ["sole_proprietor", "Sole proprietor"],
  ["single_member_llc", "Single-member LLC (disregarded entity)"],
  ["c_corporation", "C corporation"],
  ["s_corporation", "S corporation"],
  ["partnership", "Partnership"],
  ["trust_estate", "Trust or estate"],
  ["llc_c", "LLC taxed as C corporation"],
  ["llc_s", "LLC taxed as S corporation"],
  ["llc_p", "LLC taxed as partnership"],
];

const inputClass = "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base";

export function ContractorW9Form() {
  const [w9, setW9] = useState<W9 | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState({
    legalName: "",
    businessName: "",
    taxClassification: "individual",
    tinType: "ssn",
    tin: "",
    addressLine1: "",
    city: "",
    state: "TX",
    postalCode: "",
    signature: "",
    certified: false,
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ w9: W9 | null }>("/api/contractors/w9?scope=me")
      .then((result) => {
        setW9(result.w9);
        if (result.w9) {
          setForm((prev) => ({
            ...prev,
            legalName: result.w9!.legalName,
            businessName: result.w9!.businessName,
            taxClassification: result.w9!.taxClassification,
            tinType: result.w9!.tinType,
            addressLine1: result.w9!.addressLine1,
            city: result.w9!.city,
            state: result.w9!.state,
            postalCode: result.w9!.postalCode,
          }));
        }
      })
      .catch(() => null)
      .finally(() => setLoaded(true));
  }, []);

  async function submit() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ w9: W9 }>("/api/contractors/w9", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setW9(result.w9);
      setForm((prev) => ({ ...prev, tin: "", signature: "", certified: false }));
      setNotice("Your W-9 is signed and saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your W-9.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return null;

  return (
    <section className="mt-5 rounded-3xl border border-line bg-white p-5" aria-labelledby="w9-title">
      <h2 id="w9-title" className="font-display text-2xl text-pine-deep">
        Form W-9
      </h2>
      <p className="mt-1 text-sm leading-6 text-muted">
        Your company needs a signed W-9 to prepare your 1099-NEC. Your tax ID is encrypted and only the last four digits are shown.
      </p>
      {w9?.signedAt ? (
        <p className="mt-2 text-sm text-pine-deep">
          Signed by {w9.signature} on {new Date(w9.signedAt).toLocaleDateString("en-US")} · TIN {w9.tinMasked || "on file"}. You can
          update it below.
        </p>
      ) : (
        <p className="mt-2 text-sm text-copper">Not signed yet.</p>
      )}
      <form
        className="mt-4 grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="text-sm">
          Legal name
          <input className={inputClass} value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} required />
        </label>
        <label className="text-sm">
          Business name (if different)
          <input className={inputClass} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
        </label>
        <label className="text-sm">
          Federal tax classification
          <select className={inputClass} value={form.taxClassification} onChange={(e) => setForm({ ...form, taxClassification: e.target.value })}>
            {CLASSIFICATIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          TIN type
          <select className={inputClass} value={form.tinType} onChange={(e) => setForm({ ...form, tinType: e.target.value })}>
            <option value="ssn">SSN</option>
            <option value="ein">EIN</option>
          </select>
        </label>
        <label className="text-sm sm:col-span-2">
          {form.tinType === "ein" ? "EIN" : "SSN"} {w9?.tinMasked ? "(leave blank to keep " + w9.tinMasked + ")" : ""}
          <input
            className={inputClass}
            inputMode="numeric"
            autoComplete="off"
            value={form.tin}
            onChange={(e) => setForm({ ...form, tin: e.target.value })}
            placeholder="9 digits"
          />
        </label>
        <label className="text-sm sm:col-span-2">
          Street address
          <input className={inputClass} value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} required />
        </label>
        <label className="text-sm">
          City
          <input className={inputClass} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            State
            <input className={inputClass} maxLength={2} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} required />
          </label>
          <label className="text-sm">
            ZIP
            <input className={inputClass} inputMode="numeric" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} required />
          </label>
        </div>
        <div className="rounded-2xl border border-line bg-paper p-4 text-sm leading-6 sm:col-span-2">
          <p className="font-semibold text-pine-deep">Part II · Certification</p>
          <p className="mt-1">Under penalties of perjury, I certify that:</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>The number shown on this form is my correct taxpayer identification number (or I am waiting for a number to be issued to me); and</li>
            <li>
              I am not subject to backup withholding because: (a) I am exempt from backup withholding, or (b) I have not been notified by the Internal Revenue Service (IRS) that I am subject to backup withholding as a result of a failure to report all interest or dividends, or (c) the IRS has notified me that I am no longer subject to backup withholding; and
            </li>
            <li>I am a U.S. citizen or other U.S. person; and</li>
            <li>The FATCA code(s) entered on this form (if any) indicating that I am exempt from FATCA reporting is correct.</li>
          </ol>
          <p className="mt-2 text-muted">
            If the IRS has notified you that you are currently subject to backup withholding, do not check the box below. Instead, give your employer (the payer) a paper IRS Form W-9 with item 2 crossed out.
          </p>
        </div>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={form.certified} onChange={(e) => setForm({ ...form, certified: e.target.checked })} />
          <span>
            Under penalties of perjury, I certify that all four Part II statements above are true and correct.
          </span>
        </label>
        <p className="text-xs leading-5 text-muted sm:col-span-2">
          Electronic signature notice: signing this W-9 electronically is voluntary. By typing your name and submitting, you agree to sign electronically under the federal E-SIGN Act and the Texas Uniform Electronic Transactions Act. If you prefer, you may give your employer a signed paper IRS Form W-9 instead. You can print or save a copy of your signed W-9 details for your records.
        </p>
        <label className="text-sm sm:col-span-2">
          E-signature (type your legal name)
          <input className={inputClass} value={form.signature} onChange={(e) => setForm({ ...form, signature: e.target.value })} required />
        </label>
        {error ? <p className="text-sm text-alert sm:col-span-2">{error}</p> : null}
        {notice ? <p className="text-sm text-pine-deep sm:col-span-2">{notice}</p> : null}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
        >
          {busy ? "Saving…" : w9?.signedAt ? "Update and re-sign W-9" : "Sign and submit W-9"}
        </button>
      </form>
    </section>
  );
}
