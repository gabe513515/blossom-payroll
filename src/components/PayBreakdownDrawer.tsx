"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { canRunPayroll, useAccess } from "@/components/AccessProvider";
import { MaskedMoney } from "@/components/MaskedMoney";
import { PayRingChart } from "@/components/PayRingChart";
import { Button, Modal } from "@/components/ui";
import { api, hoursLabel } from "@/lib/api";
import { formatRange } from "@/lib/dates";
import { asPayFrequency, payFrequencyLabel } from "@/lib/pay-schedule";

type PayBreakdown = {
  employee: {
    id: number;
    firstName: string;
    lastName: string;
    role: string;
    departmentName: string;
    payRate: number;
    payFrequency: string;
    workerType: string;
    retirementRate: number;
    withholdingRate: number;
    flatWithholdingOverride: boolean;
    w4FilingStatus: string;
    w4ExtraWithholding: number;
    hireDate: string;
    taxState: string;
  };
  latest: {
    start: string;
    end: string;
    status: string;
    regularHours: number;
    overtimeHours: number;
    grossPay: number;
    tips: number;
    withholding: number;
    federalWithholding: number;
    stateWithholding: number;
    socialSecurity: number;
    medicare: number;
    otherDeductions: number;
    retirementEmployee: number;
    retirementEmployer: number;
    netPay: number;
  } | null;
  stubs: Array<{ runId: number; start: string; end: string; grossPay: number; netPay: number; status: string }>;
  ytd: {
    year: number;
    wages: number;
    withheld: number;
    tips: number;
    deferrals: number;
    employerRetirement: number;
    federalWithholding: number;
    stateWithholding: number;
    socialSecurity: number;
    medicare: number;
    periods: number;
  };
  benefits: Array<{ benefitId: number; name: string; category: string; summary: string; status: string }>;
};

export function canOpenPayBreakdown(access: ReturnType<typeof useAccess>, employeeId: number): boolean {
  return canRunPayroll(access) || access.employeeId === employeeId;
}

export { MaskedMoney } from "@/components/MaskedMoney";

export function EmployeeNameButton({
  employeeId,
  children,
  className = "",
}: {
  employeeId: number;
  children: React.ReactNode;
  className?: string;
}) {
  const access = useAccess();
  const [open, setOpen] = useState(false);
  if (!canOpenPayBreakdown(access, employeeId)) {
    return <span className={className}>{children}</span>;
  }
  return (
    <>
      <button
        type="button"
        className={`text-left font-medium text-pine-deep underline-offset-2 hover:underline ${className}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {children}
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(<PayBreakdownDrawer employeeId={employeeId} onClose={() => setOpen(false)} />, document.body)
        : null}
    </>
  );
}

export function PayBreakdownDrawer({ employeeId, onClose }: { employeeId: number; onClose: () => void }) {
  const [data, setData] = useState<PayBreakdown | null>(null);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    api<PayBreakdown>(`/api/pay-breakdown?employeeId=${employeeId}`)
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the pay breakdown."));
  }, [employeeId]);

  const latest = data?.latest;
  const gross = latest?.grossPay ?? 0;
  const tax = latest ? latest.federalWithholding + latest.stateWithholding + latest.socialSecurity + latest.medicare : 0;
  const deductions = latest ? latest.retirementEmployee + latest.otherDeductions : 0;
  const net = latest?.netPay ?? 0;

  return (
    <Modal title={data ? `${data.employee.firstName} ${data.employee.lastName}` : "Pay breakdown"} onClose={onClose}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Pay amounts stay hidden until you choose to show them.</p>
        <Button variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setVisible((open) => !open)} aria-pressed={visible}>
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          {visible ? "Hide pay" : "Show pay"}
        </Button>
      </div>
      {error ? <p className="text-sm text-alert">{error}</p> : null}
      {!data && !error ? <p className="text-sm text-muted">Loading pay details…</p> : null}
      {data ? (
        <div className="grid gap-4">
          <section className="rounded-2xl bg-paper p-3 text-sm">
            <p className="font-medium text-pine-deep">
              {data.employee.role}
              {data.employee.departmentName ? ` · ${data.employee.departmentName}` : ""}
            </p>
            <p className="mt-1 text-muted">
              {data.employee.workerType === "1099" ? "1099 contractor" : "W-2 employee"} · {payFrequencyLabel(asPayFrequency(data.employee.payFrequency))}
            </p>
            <dl className="mt-3 grid gap-2">
              <PayRow label="Pay rate" value={<MaskedMoney value={data.employee.payRate} visible={visible} suffix="/hr" />} />
              <PayRow
                label="W-4 / withholding"
                value={
                  data.employee.workerType === "1099"
                    ? "No W-4 withholding"
                    : data.employee.flatWithholdingOverride
                      ? `${(data.employee.withholdingRate * 100).toFixed(1)}% flat`
                      : data.employee.w4FilingStatus
                        ? `W-4 ${data.employee.w4FilingStatus.replaceAll("_", " ")}`
                        : "IRS W-4 brackets"
                }
              />
              <PayRow
                label="401(k)"
                value={
                  data.employee.retirementRate > 0
                    ? `${(data.employee.retirementRate * 100).toFixed(0)}% employee · company 3%`
                    : "Not contributing"
                }
              />
            </dl>
          </section>

          <section>
            <h3 className="font-medium">Latest pay period</h3>
            {latest ? (
              <>
                <p className="mt-1 text-sm text-muted">
                  {formatRange(latest.start, latest.end)} · {latest.status} · {hoursLabel(latest.regularHours + latest.overtimeHours)}
                </p>
                <div className="mt-3">
                  <PayRingChart
                    payDateLabel={formatRange(latest.start, latest.end)}
                    grossPay={gross}
                    netPay={net}
                    withholding={tax || latest.withholding}
                    deductions={deductions}
                    visible={visible}
                  />
                </div>
                <dl className="mt-3 grid gap-2 text-sm">
                  <PayRow label="Regular hours" value={hoursLabel(latest.regularHours)} />
                  <PayRow label="Overtime hours" value={hoursLabel(latest.overtimeHours)} />
                  <PayRow label="Tips" value={<MaskedMoney value={latest.tips} visible={visible} />} />
                  <PayRow label="Gross pay" value={<MaskedMoney value={latest.grossPay} visible={visible} />} />
                  <PayRow label="Federal withholding" value={<MaskedMoney value={latest.federalWithholding} visible={visible} />} />
                  <PayRow label="State withholding" value={<MaskedMoney value={latest.stateWithholding} visible={visible} />} />
                  <PayRow label="Social Security" value={<MaskedMoney value={latest.socialSecurity} visible={visible} />} />
                  <PayRow label="Medicare" value={<MaskedMoney value={latest.medicare} visible={visible} />} />
                  <PayRow label="401(k) employee" value={<MaskedMoney value={latest.retirementEmployee} visible={visible} />} />
                  <PayRow label="401(k) company" value={<MaskedMoney value={latest.retirementEmployer} visible={visible} />} />
                  <PayRow label="Other deductions" value={<MaskedMoney value={latest.otherDeductions} visible={visible} />} />
                  <PayRow label="Net pay" value={<MaskedMoney value={latest.netPay} visible={visible} />} />
                </dl>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">No payroll has been issued for this person yet.</p>
            )}
          </section>

          <section>
            <h3 className="font-medium">{data.ytd.year} year to date</h3>
            <dl className="mt-2 grid gap-2 text-sm">
              <PayRow label="Wages" value={<MaskedMoney value={data.ytd.wages} visible={visible} />} />
              <PayRow label="Federal withholding" value={<MaskedMoney value={data.ytd.federalWithholding} visible={visible} />} />
              <PayRow label="State withholding" value={<MaskedMoney value={data.ytd.stateWithholding} visible={visible} />} />
              <PayRow label="Social Security" value={<MaskedMoney value={data.ytd.socialSecurity} visible={visible} />} />
              <PayRow label="Medicare" value={<MaskedMoney value={data.ytd.medicare} visible={visible} />} />
              <PayRow label="Total withheld" value={<MaskedMoney value={data.ytd.withheld} visible={visible} />} />
              <PayRow label="401(k) deferrals" value={<MaskedMoney value={data.ytd.deferrals} visible={visible} />} />
              <PayRow label="Tips" value={<MaskedMoney value={data.ytd.tips} visible={visible} />} />
            </dl>
          </section>

          <section>
            <h3 className="font-medium">Benefits</h3>
            {data.benefits.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No benefit elections on file.</p>
            ) : (
              <ul className="mt-2 grid gap-2 text-sm">
                {data.benefits.map((benefit) => (
                  <li key={benefit.benefitId} className="rounded-2xl bg-paper px-3 py-2">
                    <p className="font-medium">{benefit.name}</p>
                    <p className="text-muted">
                      {benefit.category} · {benefit.status}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

function PayRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

