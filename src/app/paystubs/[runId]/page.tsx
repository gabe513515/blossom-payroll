"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, money } from "@/lib/api";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";

type Stub = { employeeId: number; employeeName: string; netPay: number; runId: number };

export default function PrintAllStubsPage() {
  const access = useAccess();
  const params = useParams<{ runId: string }>();
  const [stubs, setStubs] = useState<Stub[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!canRunPayroll(access)) {
      setError("Print all stubs is for company admins and payroll specialists.");
      return;
    }
    api<{ stubs: Stub[] }>(`/api/paystubs/${params.runId}`)
      .then((result) => setStubs(result.stubs))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load pay stubs."));
  }, [access, params.runId]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <h1 className="font-display text-3xl text-pine-deep">Print all stubs</h1>
        <button type="button" className="min-h-11 rounded-full bg-pine px-4 text-sm text-white" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
      </div>
      {error ? <p className="text-sm text-alert">{error}</p> : null}
      <div className="grid gap-4">
        {stubs.map((stub) => (
          <article key={stub.employeeId} className="rounded-3xl border border-line bg-white p-4">
            <p className="font-medium">{stub.employeeName}</p>
            <p className="text-sm text-muted">Net {money(stub.netPay)}</p>
            <Link className="text-sm text-pine print:hidden" href={`/paystubs/${params.runId}/${stub.employeeId}`}>
              Open stub
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}
