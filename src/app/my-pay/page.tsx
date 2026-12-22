"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, hoursLabel, money } from "@/lib/api";
import { formatDayLabel, formatRange } from "@/lib/dates";
import type { Employee } from "@/lib/types";
import { ErrorBanner, PageHeader } from "@/components/ui";

type MyPay = {
  employee: Employee;
  payday: string;
  hours: number;
  estimatedEarnings: number;
  ptoBalance: number;
  stubs: Array<{ runId: number; start: string; end: string; netPay: number; status: string }>;
  w2ByYear: Array<{ year: number; wages: number; withheld: number }>;
  documents: Array<{ id: number; title: string; category: string; requiresAck: boolean; acknowledged: boolean }>;
  w4: { filingStatus: string; extraWithholding: number };
};

export default function MyPayPage() {
  const [data, setData] = useState<MyPay | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<MyPay>("/api/my-pay")
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load My Pay."));
  }, []);

  return (
    <div>
      <PageHeader eyebrow="My Pay" title="My Pay" description="Your own pay, W-4, stubs, W-2, deposit, and documents." />
      <ErrorBanner message={error} />
      {data ? (
        <div className="grid gap-4">
          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="font-medium">
              {data.employee.firstName} {data.employee.lastName}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {data.employee.role} · {money(data.employee.payRate)}/hr · {data.employee.email}
            </p>
            <p className="mt-2 text-sm">W-4: {data.w4.filingStatus || "Not on file"} · extra withholding {data.w4.extraWithholding}</p>
            <p className="mt-2 text-sm">Next payday: {formatDayLabel(data.payday)}</p>
            <p className="mt-2 text-sm">
              Current period: {hoursLabel(data.hours)} · estimated earnings {money(data.estimatedEarnings)}
            </p>
            <p className="mt-2 text-sm">PTO balance: {data.ptoBalance} hours</p>
            <p className="mt-2 text-sm">
              Direct deposit: {data.employee.bankAccountLast4 ? `Account ending ${data.employee.bankAccountLast4}` : "Not on file"}
            </p>
          </section>
          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Pay stub history</h2>
            {data.stubs.length === 0 ? <p className="text-sm text-muted">No pay stubs yet.</p> : null}
            <ul className="grid gap-2">
              {data.stubs.map((stub) => (
                <li key={stub.runId}>
                  <Link href={`/paystubs/${stub.runId}/${data.employee.id}`} className="flex justify-between rounded-2xl bg-paper px-3 py-3 text-sm">
                    <span>{formatRange(stub.start, stub.end)}</span>
                    <span>{money(stub.netPay)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Year-End Wage & Tax Summary (For CPA / Filing Preparation — Not an Official IRS Form W-2)</h2>
            {data.w2ByYear.map((row) => (
              <p key={row.year} className="text-sm">
                {row.year}: wages {money(row.wages)} · withheld {money(row.withheld)}
              </p>
            ))}
          </section>
          <section className="rounded-3xl border border-line bg-card p-4">
            <h2 className="mb-3 font-medium">Company documents</h2>
            {data.documents.map((doc) => (
              <p key={doc.id} className="text-sm">
                {doc.title} · {doc.acknowledged ? "Acknowledged" : doc.requiresAck ? "Needs acknowledgment" : "Available"}
              </p>
            ))}
          </section>
        </div>
      ) : null}
    </div>
  );
}
