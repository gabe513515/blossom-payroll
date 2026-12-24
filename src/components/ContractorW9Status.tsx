"use client";

import { useEffect, useState } from "react";
import { api, money } from "@/lib/api";

type Row = {
  employeeId: number;
  contractorName: string;
  totalPaid: number;
  requires1099Nec: boolean;
  w9Signed: boolean;
  w9SignedAt: string | null;
  tinMasked: string;
};

export function ContractorW9Status({ year }: { year: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let active = true;
    api<{ contractors: Row[] }>("/api/contractors/w9?year=" + encodeURIComponent(year))
      .then((result) => {
        if (active) setRows(result.contractors);
      })
      .catch(() => {
        if (active) setRows([]);
      });
    return () => {
      active = false;
    };
  }, [year]);

  if (!rows || rows.length === 0) return null;
  const missing = rows.filter((row) => !row.w9Signed).length;

  return (
    <div className="mt-4 rounded-2xl border border-line bg-paper p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-pine-deep">Contractor W-9 status ({year})</p>
        <a
          href={"/api/payroll/1099-nec?year=" + encodeURIComponent(year) + "&format=csv"}
          className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium"
        >
          1099-NEC Readiness CSV
        </a>
      </div>
      <p className="mt-1 text-sm text-muted">
        {missing === 0
          ? "Every contractor has a signed W-9 on file."
          : missing + " contractor" + (missing === 1 ? "" : "s") + " still need a signed W-9. Contractors can sign theirs on their My Pay page."}
      </p>
      <ul className="mt-2 grid gap-1 text-sm">
        {rows.map((row) => (
          <li key={row.employeeId} className="flex flex-wrap justify-between gap-2 border-b border-line/60 py-1 last:border-0">
            <span>
              {row.contractorName} · {money(row.totalPaid)} paid{row.requires1099Nec ? " · 1099-NEC required" : ""}
            </span>
            <span className={row.w9Signed ? "text-pine-deep" : "text-copper"}>
              {row.w9Signed
                ? "W-9 signed" + (row.w9SignedAt ? " " + new Date(row.w9SignedAt).toLocaleDateString("en-US") : "") + (row.tinMasked ? " · TIN " + row.tinMasked : "")
                : "W-9 missing"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
