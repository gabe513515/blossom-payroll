"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { defaultHoursForFrequency, previewPaycheck, type PreviewFilingStatus, type PreviewPayType } from "@/lib/paycheck-preview";
import { SUPPORTED_TAX_YEARS, TAX_YEAR, type SupportedTaxYear } from "@/lib/tax-year";
import { payFrequencyLabel } from "@/lib/pay-schedule";
import type { PayFrequency } from "@/lib/types";

const fieldClass =
  "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base text-ink outline-none focus:border-pine";

const FREQUENCIES: PayFrequency[] = ["weekly", "biweekly", "semimonthly", "monthly"];

const FILING: Array<[PreviewFilingStatus, string]> = [
  ["single", "Single or married filing separately"],
  ["married", "Married filing jointly"],
  ["head_of_household", "Head of household"],
];

function money(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function num(value: string): number {
  const n = Number(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function PaycheckPreviewCalculator() {
  const [payType, setPayType] = useState<PreviewPayType>("hourly");
  const [rate, setRate] = useState("18");
  const [frequency, setFrequency] = useState<PayFrequency>("biweekly");
  const [hours, setHours] = useState(String(defaultHoursForFrequency("biweekly")));
  const [hoursTouched, setHoursTouched] = useState(false);
  const [salary, setSalary] = useState("52000");
  const [filing, setFiling] = useState<PreviewFilingStatus>("single");
  const [priorYtd, setPriorYtd] = useState("");
  const [taxYear, setTaxYear] = useState<SupportedTaxYear>(TAX_YEAR);

  const result = useMemo(
    () =>
      previewPaycheck({
        payType,
        hourlyRate: num(rate),
        hours: num(hours),
        annualSalary: num(salary),
        payFrequency: frequency,
        filingStatus: filing,
        priorYtdWages: num(priorYtd),
        taxYear,
      }),
    [payType, rate, hours, salary, frequency, filing, priorYtd, taxYear],
  );

  function changeFrequency(next: PayFrequency) {
    setFrequency(next);
    if (!hoursTouched) setHours(String(defaultHoursForFrequency(next)));
  }

  const showAdditional = result.additionalMedicare > 0;
  const hasPrior = result.priorYtdWages > 0;

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-start [&>*]:min-w-0">
      <form className="grid gap-4 rounded-3xl border border-line bg-white p-5 sm:p-6" onSubmit={(e) => e.preventDefault()} aria-label="Paycheck preview inputs">
        <fieldset>
          <legend className="text-sm font-medium text-pine-deep">Tax year</legend>
          <div className="mt-2 grid grid-cols-2 gap-2" role="group">
            {[...SUPPORTED_TAX_YEARS].reverse().map((yr) => (
              <button
                key={yr}
                type="button"
                aria-pressed={taxYear === yr}
                onClick={() => setTaxYear(yr)}
                className={
                  "min-h-11 rounded-full border px-4 text-sm font-medium " +
                  (taxYear === yr ? "border-pine bg-pine text-white" : "border-line bg-white text-pine-deep")
                }
              >
                {yr}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-pine-deep">Pay type</legend>
          <div className="mt-2 grid grid-cols-2 gap-2" role="group">
            {(["hourly", "salary"] as PreviewPayType[]).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={payType === type}
                onClick={() => setPayType(type)}
                className={
                  "min-h-11 rounded-full border px-4 text-sm font-medium " +
                  (payType === type ? "border-pine bg-pine text-white" : "border-line bg-white text-pine-deep")
                }
              >
                {type === "hourly" ? "Hourly" : "Salaried"}
              </button>
            ))}
          </div>
        </fieldset>

        {payType === "hourly" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm" htmlFor="pcp-rate">
              Hourly rate
              <input id="pcp-rate" className={fieldClass} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </label>
            <label className="text-sm" htmlFor="pcp-hours">
              Hours this pay period
              <input
                id="pcp-hours"
                className={fieldClass}
                inputMode="decimal"
                value={hours}
                onChange={(e) => {
                  setHoursTouched(true);
                  setHours(e.target.value);
                }}
              />
            </label>
          </div>
        ) : (
          <label className="text-sm" htmlFor="pcp-salary">
            Annual salary
            <input id="pcp-salary" className={fieldClass} inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} />
          </label>
        )}

        <label className="text-sm" htmlFor="pcp-frequency">
          Pay frequency
          <select id="pcp-frequency" className={fieldClass} value={frequency} onChange={(e) => changeFrequency(e.target.value as PayFrequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {payFrequencyLabel(f)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm" htmlFor="pcp-filing">
          W-4 filing status
          <select id="pcp-filing" className={fieldClass} value={filing} onChange={(e) => setFiling(e.target.value as PreviewFilingStatus)}>
            {FILING.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm" htmlFor="pcp-ytd">
          Wages already paid this year <span className="text-muted">(optional)</span>
          <input
            id="pcp-ytd"
            className={fieldClass}
            inputMode="decimal"
            placeholder="0"
            value={priorYtd}
            onChange={(e) => setPriorYtd(e.target.value)}
          />
          <span className="mt-1 block text-xs leading-5 text-muted">
            Useful for a mid-year switch. It affects the Social Security wage cap, Additional Medicare, and employer unemployment tax.
          </span>
        </label>
      </form>

      <div className="grid gap-4" aria-live="polite">
        <div className="overflow-hidden rounded-3xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-5 py-3.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-copper">Pay stub preview</p>
              <p className="mt-0.5 font-display text-xl text-pine-deep">Blossom Payroll</p>
            </div>
            <div className="text-left text-xs text-muted sm:text-right">
              <p className="font-semibold text-pine-deep">{payFrequencyLabel(frequency)} pay</p>
              <p>Tax year {result.taxYear} · Texas</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-3.5">
            <div className="text-sm">
              <p className="font-semibold text-pine-deep">Sample employee</p>
              <p className="text-xs text-muted">
                {payType === "hourly" ? "Hourly W-2" : "Salaried W-2"} · {FILING.find(([v]) => v === filing)?.[1]}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted">Net pay</p>
              <p className="font-display text-3xl text-pine-deep" data-testid="pcp-net">
                {money(result.netPay)}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto px-5 py-4">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="pb-2 font-medium">Item</th>
                  <th className="pb-2 pl-3 text-right font-medium">This period</th>
                  <th className="pb-2 pl-3 text-right font-medium">YTD</th>
                </tr>
              </thead>
              <tbody>
                {payType === "hourly" ? (
                  <StubRow label={`Regular ${result.regularHours} hrs @ ${money(result.hourlyRate)}`} current={money(result.regularPay)} />
                ) : (
                  <StubRow label="Salary" current={money(result.regularPay)} />
                )}
                {result.overtimeHours > 0 ? (
                  <StubRow label={`Overtime ${result.overtimeHours} hrs @ 1.5x`} current={money(result.overtimePay)} />
                ) : null}
                <StubRow label="Gross pay" current={money(result.grossPay)} ytd={money(result.ytdGross)} strong />
                <StubRow label="Federal income tax" current={money(result.federal)} />
                <StubRow label="Texas state income tax" current={money(result.state)} />
                <StubRow label="Social Security (6.2%)" current={money(result.socialSecurity)} />
                <StubRow label="Medicare (1.45%)" current={money(result.medicare)} />
                {showAdditional ? <StubRow label="Additional Medicare (0.9%)" current={money(result.additionalMedicare)} /> : null}
                <StubRow label="Net pay" current={money(result.netPay)} strong />
              </tbody>
            </table>
          </div>
          {hasPrior ? (
            <p className="border-t border-line px-5 py-3 text-xs leading-5 text-muted">
              YTD gross includes {money(result.priorYtdWages)} paid earlier this year. Earlier tax amounts come from your prior payroll records, so only this check&apos;s taxes are shown.
            </p>
          ) : null}
        </div>

        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-sm font-medium text-pine-deep">What this paycheck costs the employer</p>
          <dl className="mt-3 grid gap-1.5 text-sm">
            <CostRow label="Gross wages" value={money(result.grossPay)} />
            <CostRow label="Employer Social Security (6.2%)" value={money(result.employerSocialSecurity)} />
            <CostRow label="Employer Medicare (1.45%)" value={money(result.employerMedicare)} />
            <CostRow label="Federal unemployment (FUTA, 0.6%)" value={money(result.futa)} />
            <CostRow label={`Texas unemployment (SUTA, ${result.sutaRatePercent}% new-employer rate)`} value={money(result.suta)} />
            <div className="mt-1 flex justify-between gap-3 border-t border-line pt-2 font-semibold text-pine-deep">
              <dt>Total employer cost</dt>
              <dd data-testid="pcp-employer-total">{money(result.totalEmployerCost)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-5 text-muted">
            Estimate for a W-2 employee with a standard {result.taxYear} W-4 and no pre-tax deductions or extra withholding. Your assigned Texas unemployment rate may differ. Blossom Payroll uses these same {result.taxYear} calculations on real pay runs.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
            Create your account
          </Link>
          <a href="tel:4329945563" className="inline-flex min-h-12 items-center whitespace-nowrap rounded-full border border-line bg-white px-6 text-sm font-medium text-pine-deep">
            Call 432-994-5563
          </a>
        </div>
      </div>
    </div>
  );
}

function StubRow({ label, current, ytd = "-", strong = false }: { label: string; current: string; ytd?: string; strong?: boolean }) {
  return (
    <tr className={"border-b border-line " + (strong ? "font-semibold text-pine-deep" : "")}>
      <td className="py-2 pr-2">{label}</td>
      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">{current}</td>
      <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">{ytd}</td>
    </tr>
  );
}

function CostRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
