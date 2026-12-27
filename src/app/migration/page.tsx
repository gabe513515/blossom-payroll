"use client";

import { useState } from "react";
import { ManagerOnly } from "@/components/AccessProvider";
import { Button, ErrorBanner, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import {
  MIGRATION_PRESETS,
  type MigrationParseResult,
  type MigrationProviderFormat,
} from "@/lib/csv-migration";

export default function MigrationPage() {
  return (
    <ManagerOnly>
      <MigrationDesk />
    </ManagerOnly>
  );
}

function MigrationDesk() {
  const [format, setFormat] = useState<MigrationProviderFormat>("auto");
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<MigrationParseResult | null>(null);
  const [commitResult, setCommitResult] = useState<{
    imported: number;
    duplicatesSkipped: number;
    skippedCapacity: number;
    importedYtdGross: number;
    detectedFormat: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsv(typeof reader.result === "string" ? reader.result : "");
      setPreview(null);
      setCommitResult(null);
    };
    reader.readAsText(file);
  }

  async function runPreview() {
    setLoading(true);
    setError("");
    setCommitResult(null);
    try {
      const res = await api<MigrationParseResult & { mode: "preview" }>("/api/migration/import", {
        method: "POST",
        body: JSON.stringify({ mode: "preview", format, csv }),
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not validate CSV.");
    } finally {
      setLoading(false);
    }
  }

  async function runCommit() {
    setLoading(true);
    setError("");
    try {
      const res = await api<{
        imported: number;
        duplicatesSkipped: number;
        skippedCapacity: number;
        importedYtdGross: number;
        detectedFormat: string;
      }>("/api/migration/import", {
        method: "POST",
        body: JSON.stringify({ mode: "commit", format, csv }),
      });
      setCommitResult(res);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import employees.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Import & Migration"
        title="Payroll CSV Migration Importer"
        description="Migrate employee rosters and year-to-date (YTD) wages from any prior payroll provider in one upload. Automatic column mapping, formula-injection sanitization, duplicate detection, and full audit logging included."
      />

      <ErrorBanner message={error} />

      {commitResult ? (
        <div className="mb-6 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
          <p className="font-semibold">Migration complete ({commitResult.detectedFormat})</p>
          <p className="mt-1">
            Imported <strong>{commitResult.imported}</strong> employees ·{" "}
            <strong>{commitResult.duplicatesSkipped}</strong> duplicates skipped ·{" "}
            <strong>${commitResult.importedYtdGross.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong> prior YTD gross wages recorded.
          </p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">1. Upload or Paste Prior Payroll CSV</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-pine-deep">
              Source Export Format
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as MigrationProviderFormat)}
                className="mt-1.5 w-full rounded-2xl border border-line bg-paper px-3.5 py-2.5 text-sm text-pine-deep"
              >
                <option value="auto">Auto-Detect From Headers (Recommended)</option>
                {MIGRATION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-pine-deep">
              Upload CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="mt-1.5 block w-full rounded-2xl border border-line bg-paper px-3 py-2 text-sm text-pine-deep"
              />
            </label>
          </div>

          <label className="mt-4 block text-sm font-medium text-pine-deep">
            Or Paste CSV Contents
            <textarea
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value);
                setPreview(null);
              }}
              rows={8}
              placeholder="Paste header row and employee rows with pay rates and YTD wages..."
              className="mt-1.5 w-full rounded-2xl border border-line bg-paper p-3.5 font-mono text-xs text-pine-deep"
            />
          </label>

          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={runPreview} disabled={loading || !csv.trim()}>
              {loading ? "Validating..." : "Validate & Preview Mapping"}
            </Button>
            {preview && preview.rows.length > 0 ? (
              <Button onClick={runCommit} disabled={loading}>
                Import {preview.rows.length} Valid Employees
              </Button>
            ) : null}
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="font-display text-xl text-pine-deep">Supported Export Schemas</h2>
          <ul className="mt-3 grid gap-3 text-sm">
            {MIGRATION_PRESETS.map((preset) => (
              <li key={preset.id} className="rounded-2xl border border-line bg-paper p-3.5">
                <p className="font-semibold text-pine-deep">{preset.label}</p>
                <p className="mt-0.5 text-xs text-muted">{preset.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {preview ? (
        <div className="mt-6 rounded-3xl border border-line bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-pine-deep">2. Validation &amp; Mapping Preview</h2>
              <p className="text-sm text-muted">
                Detected format: <strong>{preview.detectedFormat}</strong> ·{" "}
                <strong>{preview.totals.validCount}</strong> ready ·{" "}
                <strong>{preview.totals.duplicateCount}</strong> duplicates ·{" "}
                <strong>{preview.totals.errorCount}</strong> warnings · Total YTD Gross:{" "}
                <strong>${preview.totals.totalYtdGross.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {preview.mappedColumns.map((col) => (
              <span
                key={col.sourceHeader}
                className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-pine-deep"
              >
                {col.sourceHeader} → {col.mappedField}
              </span>
            ))}
          </div>

          {preview.rows.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase text-muted">
                    <th className="py-2 pr-3">Name</th>
                    <th className="px-2 py-2">Email</th>
                    <th className="px-2 py-2">Role / Type</th>
                    <th className="px-2 py-2 text-right">Hourly Rate</th>
                    <th className="px-2 py-2 text-right">Prior YTD Gross</th>
                    <th className="px-2 py-2 text-right">Prior YTD Fed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {preview.rows.slice(0, 25).map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="py-2 pr-3 font-medium text-pine-deep">
                        {r.firstName} {r.lastName}
                      </td>
                      <td className="px-2 py-2 text-muted">{r.email || "(auto-generated)"}</td>
                      <td className="px-2 py-2 text-muted">
                        {r.role} · {r.workerType.toUpperCase()}
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-pine-deep">
                        ${r.payRate.toFixed(2)}{r.convertedFromSalary ? " (from salary)" : ""}
                      </td>
                      <td className="px-2 py-2 text-right">${r.ytdGross.toFixed(2)}</td>
                      <td className="px-2 py-2 text-right">${r.ytdFederalTax.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {preview.duplicates.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <p className="font-semibold">Duplicates automatically excluded ({preview.duplicates.length}):</p>
              <ul className="mt-1 list-disc pl-4">
                {preview.duplicates.slice(0, 10).map((d) => (
                  <li key={d.rowNumber}>
                    Row {d.rowNumber}: {d.firstName} {d.lastName} ({d.email || "no email"}) — {d.duplicateReason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.errors.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-950">
              <p className="font-semibold">Skipped rows ({preview.errors.length}):</p>
              <ul className="mt-1 list-disc pl-4">
                {preview.errors.slice(0, 10).map((e, idx) => (
                  <li key={idx}>
                    Row {e.rowNumber}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
