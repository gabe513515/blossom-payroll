"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, hoursLabel, money } from "@/lib/api";
import { PayRevealToggle } from "@/components/MaskedMoney";
import { formatRange } from "@/lib/dates";

type Stub = {
  employeeName: string;
  displayName: string;
  footer: string;
  employerAddress?: string;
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
  localWithholding?: number;
  sdiWithholding?: number;
  pfmlWithholding?: number;
  doubleTimeHours?: number;
  doubleTimePay?: number;
  garnishmentTotal?: number;
  mealPenaltyPay?: number;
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
  const [payVisible, setPayVisible] = useState(false);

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
        <div className="flex flex-wrap gap-2">
          <PayRevealToggle visible={payVisible} onToggle={() => setPayVisible((open) => !open)} />
          <button type="button" className="min-h-11 rounded-full bg-pine px-4 text-sm text-white" onClick={() => window.print()}>
            Print / Save as PDF
          </button>
        </div>
      </div>
      <p className="text-xs uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
      <h1 className="font-display text-3xl text-pine-deep">{stub.displayName}</h1>
      {stub.employerAddress ? <p className="text-sm text-muted">{stub.employerAddress}</p> : null}
      <p className="text-sm text-muted">Pay period {formatRange(stub.periodStart, stub.periodEnd)}</p>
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
          <Row label={`Regular ${hoursLabel(stub.regularHours)} @ ${payVisible ? money(stub.payRate) : "****"}`} current={payVisible ? money(stub.regularPay) : "****"} ytd="—" />
          <Row label={`Overtime ${hoursLabel(stub.overtimeHours)}`} current={payVisible ? money(stub.overtimePay) : "****"} ytd="—" />
          {(stub.doubleTimeHours ?? 0) > 0 ? <Row label={`Double time ${hoursLabel(stub.doubleTimeHours ?? 0)}`} current={payVisible ? money(stub.doubleTimePay ?? 0) : "****"} ytd="—" /> : null}
          <Row label="Tips" current={payVisible ? money(stub.tips) : "****"} ytd="—" />
          {(stub.mealPenaltyPay ?? 0) > 0 ? <Row label="Meal/rest premium" current={payVisible ? money(stub.mealPenaltyPay ?? 0) : "****"} ytd="—" /> : null}
          <Row label="Gross pay" current={payVisible ? money(stub.grossPay) : "****"} ytd={payVisible ? money(stub.ytd.grossPay) : "****"} />
          <Row label="Federal" current={payVisible ? money(stub.federalWithholding) : "****"} ytd={payVisible ? money(stub.ytd.federalWithholding) : "****"} />
          <Row label="State" current={payVisible ? money(stub.stateWithholding) : "****"} ytd={payVisible ? money(stub.ytd.stateWithholding) : "****"} />
          {(stub.localWithholding ?? 0) > 0 ? <Row label="Local tax" current={payVisible ? money(stub.localWithholding ?? 0) : "****"} ytd="—" /> : null}
          {(stub.sdiWithholding ?? 0) > 0 ? <Row label="SDI" current={payVisible ? money(stub.sdiWithholding ?? 0) : "****"} ytd="—" /> : null}
          {(stub.pfmlWithholding ?? 0) > 0 ? <Row label="PFML" current={payVisible ? money(stub.pfmlWithholding ?? 0) : "****"} ytd="—" /> : null}
          <Row label="Social Security" current={payVisible ? money(stub.socialSecurity) : "****"} ytd={payVisible ? money(stub.ytd.socialSecurity) : "****"} />
          <Row label="Medicare" current={payVisible ? money(stub.medicare) : "****"} ytd={payVisible ? money(stub.ytd.medicare) : "****"} />
          {(stub.additionalMedicare ?? 0) > 0 || (stub.ytd.additionalMedicare ?? 0) > 0 ? (
            <Row
              label="Additional Medicare (0.9%)"
              current={payVisible ? money(stub.additionalMedicare ?? 0) : "****"}
              ytd={payVisible ? money(stub.ytd.additionalMedicare ?? 0) : "****"}
            />
          ) : null}
          <Row
            label="401(k)"
            current={payVisible ? money(stub.retirementEmployee) : "****"}
            ytd={stub.ytd.retirementEmployee != null ? (payVisible ? money(stub.ytd.retirementEmployee) : "****") : "—"}
          />
          <Row label="Other deductions" current={payVisible ? money(stub.otherDeductions) : "****"} ytd={payVisible ? money(stub.ytd.otherDeductions) : "****"} />
          {(stub.garnishmentTotal ?? 0) > 0 ? <Row label="Garnishments" current={payVisible ? money(stub.garnishmentTotal ?? 0) : "****"} ytd="—" /> : null}
          <Row label="Net pay" current={payVisible ? money(stub.netPay) : "****"} ytd={payVisible ? money(stub.ytd.netPay) : "****"} />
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
