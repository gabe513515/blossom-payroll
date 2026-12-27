"use client";

import { MaskedMoney } from "@/components/MaskedMoney";

type Slice = {
  key: string;
  label: string;
  value: number;
  color: string;
};

export function paySplit(
  input: { grossPay: number; netPay: number; withholding: number; deductions: number },
  labels: { wages?: string; taxes?: string; deductions?: string; taxColor?: string } = {},
) {
  const gross = Math.max(0, input.grossPay);
  const taxes = Math.max(0, input.withholding);
  const deductions = Math.max(0, input.deductions);
  const takeHome = Math.max(0, input.netPay);
  const total = takeHome + taxes + deductions || gross || 1;
  return {
    total,
    slices: [
      { key: "take-home", label: labels.wages ?? "Take-home", value: takeHome, color: "#1f8a5b" },
      { key: "taxes", label: labels.taxes ?? "Taxes", value: taxes, color: labels.taxColor ?? "#e2558a" },
      { key: "deductions", label: labels.deductions ?? "Deductions", value: deductions, color: "#c48a1a" },
    ] satisfies Slice[],
  };
}

export function PayRingChart({
  payDateLabel,
  grossPay,
  netPay,
  withholding,
  deductions,
  visible,
  centerCaption = "Pay date",
  wagesLabel,
  taxColor,
}: {
  payDateLabel: string;
  grossPay: number;
  netPay: number;
  withholding: number;
  deductions: number;
  visible: boolean;
  centerCaption?: string;
  wagesLabel?: string;
  taxColor?: string;
}) {
  const { total, slices } = paySplit(
    { grossPay, netPay, withholding, deductions },
    { wages: wagesLabel, taxColor },
  );
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="grid gap-4 sm:grid-cols-[160px_1fr] sm:items-center">
      <div className="relative mx-auto h-40 w-40">
        <svg viewBox="0 0 140 140" className="h-40 w-40 -rotate-90" aria-hidden="true">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#d5e4f6" strokeWidth="14" />
          {slices.map((slice) => {
            const length = (slice.value / total) * circumference;
            const circle = (
              <circle
                key={slice.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="14"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += length;
            return circle;
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-display text-lg leading-tight text-pine-deep">{payDateLabel}</p>
            <p className="max-w-[5.5rem] text-[9px] uppercase leading-tight tracking-[0.08em] text-muted lg:text-[11px] lg:tracking-[0.14em]">{centerCaption}</p>
          </div>
        </div>
      </div>
      <ul className="grid gap-2">
        {slices.map((slice) => {
          const percent = total > 0 ? (slice.value / total) * 100 : 0;
          return (
            <li key={slice.key} className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: slice.color }} />
                {slice.label}
              </span>
              <span className="text-right">
                <span className="font-medium text-pine-deep">{percent.toFixed(1)}%</span>
                <span className="mt-0.5 block text-xs text-muted">
                  <MaskedMoney value={slice.value} visible={visible} />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
