"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, hoursLabel, money } from "@/lib/api";
import { formatRange } from "@/lib/dates";

type Stub = {
  employeeName: string;
  displayName: string;
  footer: string;
  role: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  regularHours: number;
  overtimeHours: number;
  payRate: number;
  regularPay: number;
  overtimePay: number;
  tips: number;
  grossPay: number;
  federalWithholding: number;
  stateWithholding: number;
  socialSecurity: number;
  medicare: number;
  additionalMedicare?: number;
  withholding: number;
  retirementEmployee: number;
  otherDeductions: number;
  netPay: number;
  ytd: {
    grossPay: number;
    federalWithholding: number;
    stateWithholding: number;
    socialSecurity: number;
    medicare: number;
    additionalMedicare?: number;
    withholding: number;
    retirementEmployee?: number;
    otherDeductions: number;
    netPay: number;
  };
};

export default function PayStubPage() {
  const params = useParams<{ runId: string; employeeId: string }>();
  const [stub, setStub] = useState<Stub | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ stub: Stub }>(`/api/paystubs/${params.runId}/${params.employeeId}`)
      .then((result) => setStub(result.stub))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not open this pay stub."));
  }, [params.runId, params.employeeId]);

  if (error) return <p className="text-sm text-alert">{error}</p>;
  if (!stub) return <p className="text-sm text-muted">Loading pay stub…</p>;

  return (
    <article className="paystub mx-auto max-w-3xl rounded-3xl border border-line bg-white p-6 print:border-0 print:p-0">
      <div className="mb-4 flex items-start justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">Use your browser Save as PDF to keep a copy.</p>
        <button type="button" className="min-h-11 rounded-full bg-pine px-4 text-sm text-white" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
      </div>
      <p className="text-xs uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
      <h1 className="font-display text-3xl text-pine-deep">{stub.displayName}</h1>
      <p className="mt-2 text-sm">
        {stub.employeeName} · {stub.role}
      </p>
      <p className="text-sm text-muted">
        {formatRange(stub.periodStart, stub.periodEnd)} · Pay date {stub.payDate}
      </p>
      <table className="mt-5 w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="py-2">Item</th>
            <th>This period</th>
            <th>YTD</th>
          </tr>
        </thead>
        <tbody>
          <Row label={`Regular ${hoursLabel(stub.regularHours)}`} current={money(stub.regularPay)} ytd="—" />
          <Row label={`Overtime ${hoursLabel(stub.overtimeHours)}`} current={money(stub.overtimePay)} ytd="—" />
          <Row label="Tips" current={money(stub.tips)} ytd="—" />
          <Row label="Gross pay" current={money(stub.grossPay)} ytd={money(stub.ytd.grossPay)} />
          <Row label="Federal" current={money(stub.federalWithholding)} ytd={money(stub.ytd.federalWithholding)} />
          <Row label="State" current={money(stub.stateWithholding)} ytd={money(stub.ytd.stateWithholding)} />
          <Row label="Social Security" current={money(stub.socialSecurity)} ytd={money(stub.ytd.socialSecurity)} />
          <Row label="Medicare" current={money(stub.medicare)} ytd={money(stub.ytd.medicare)} />
          {(stub.additionalMedicare ?? 0) > 0 || (stub.ytd.additionalMedicare ?? 0) > 0 ? (
            <Row
              label="Additional Medicare (0.9%)"
              current={money(stub.additionalMedicare ?? 0)}
              ytd={money(stub.ytd.additionalMedicare ?? 0)}
            />
          ) : null}
          <Row
            label="401(k)"
            current={money(stub.retirementEmployee)}
            ytd={stub.ytd.retirementEmployee != null ? money(stub.ytd.retirementEmployee) : "—"}
          />
          <Row label="Other deductions" current={money(stub.otherDeductions)} ytd={money(stub.ytd.otherDeductions)} />
          <Row label="Net pay" current={money(stub.netPay)} ytd={money(stub.ytd.netPay)} />
        </tbody>
      </table>
      {stub.footer ? <p className="mt-6 text-xs text-muted">{stub.footer}</p> : null}
      <p className="mt-4 text-xs leading-5 text-muted">
        Federal and state withholding figures are estimates based on the employee&apos;s W-4 elections and employer settings.
        The employer is responsible for tax verification and filing.
      </p>
    </article>
  );
}

function Row({ label, current, ytd }: { label: string; current: string; ytd: string }) {
  return (
    <tr className="border-b border-line">
      <td className="py-2">{label}</td>
      <td>{current}</td>
      <td>{ytd}</td>
    </tr>
  );
}
