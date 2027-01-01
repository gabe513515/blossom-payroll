"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  COMPARE_MAX_HEADCOUNT,
  COMPARE_MIN_HEADCOUNT,
  clampCompareHeadcount,
  compareHeadcountPricing,
} from "@/lib/pricing-comparison";
import { formatMoney } from "@/lib/savings-calculator";

export function PricingSavingsCompare({ id = "pricing-savings-compare" }: { id?: string }) {
  const [headcount, setHeadcount] = useState(25);
  const sliderId = useId();
  const result = compareHeadcountPricing(headcount);
  const maxMonthly = Math.max(result.blossomMonthly, ...result.providers.map((p) => p.monthly), 1);

  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="rounded-3xl border border-blue-100 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Pricing &amp; savings calculator</p>
            <h2 id={id + "-title"} className="mt-1 font-display text-2xl text-pine-deep sm:text-3xl">
              Compare your cost by headcount
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
              Slide to your team size (1 to 250 employees). Blossom Payroll is one flat monthly price for your whole company,
              and your <strong className="text-pine-deep">first month is free</strong>, with no contracts.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full bg-pine px-3 py-1 text-xs font-semibold text-white">
            1 month free
          </span>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="grid content-start gap-3">
            <div className="flex items-end justify-between gap-3">
              <label htmlFor={sliderId} className="text-sm font-medium text-pine-deep">
                Number of employees
              </label>
              <input
                type="number"
                min={COMPARE_MIN_HEADCOUNT}
                max={COMPARE_MAX_HEADCOUNT}
                inputMode="numeric"
                aria-label="Number of employees"
                className="min-h-11 w-24 rounded-2xl border border-line px-3 text-right text-base"
                value={headcount}
                onChange={(event) => setHeadcount(clampCompareHeadcount(event.target.value))}
              />
            </div>
            <input
              id={sliderId}
              type="range"
              min={COMPARE_MIN_HEADCOUNT}
              max={COMPARE_MAX_HEADCOUNT}
              step={1}
              value={headcount}
              onChange={(event) => setHeadcount(clampCompareHeadcount(event.target.value))}
              className="h-11 w-full accent-[#1d4ed8]"
            />
            <div className="flex justify-between text-xs text-muted">
              <span>1</span>
              <span>125</span>
              <span>250</span>
            </div>
            <p className="text-sm text-muted">
              Your plan: <strong className="text-pine-deep">{result.planName}</strong>
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <Link
                href={"/signup?plan=" + result.planTier}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
              >
                Start free month
              </Link>
              <Link
                href="/demo"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-pine px-5 text-sm font-semibold text-pine-deep"
              >
                Try the live demo
              </Link>
            </div>
          </div>

          <div className="grid content-start gap-3" aria-live="polite">
            <div className="rounded-2xl border border-blue-100 bg-[#f4f8ff] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-pine-deep">Blossom Payroll</span>
                <strong className="text-pine-deep">{formatMoney(result.blossomMonthly)} / month</strong>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-white">
                <div className="h-full rounded-full bg-pine" style={{ width: (result.blossomMonthly / maxMonthly) * 100 + "%" }} />
              </div>
              <p className="mt-1 text-xs text-muted">
                First year with 1 month free: {formatMoney(result.blossomFirstYear)} (then {formatMoney(result.blossomAnnual)} / year)
              </p>
            </div>

            {result.providers.map((provider) => (
              <div key={provider.key} className="rounded-2xl border border-line bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{provider.label}</span>
                  <strong>{formatMoney(provider.monthly)} / month</strong>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-paper">
                  <div className="h-full rounded-full bg-[#94a3b8]" style={{ width: (provider.monthly / maxMonthly) * 100 + "%" }} />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <p className="rounded-xl bg-[#f4f8ff] px-2 py-1.5">
                    <span className="block text-muted">Monthly savings</span>
                    <strong className="text-sm text-pine-deep">
                      {provider.monthlySavings >= 0 ? formatMoney(provider.monthlySavings) : "-" + formatMoney(-provider.monthlySavings)}
                    </strong>
                  </p>
                  <p className="rounded-xl bg-[#f4f8ff] px-2 py-1.5">
                    <span className="block text-muted">Annual savings</span>
                    <strong className="text-sm text-pine-deep">
                      {provider.annualSavings >= 0 ? formatMoney(provider.annualSavings) : "-" + formatMoney(-provider.annualSavings)}
                    </strong>
                  </p>
                </div>
              </div>
            ))}
            <p className="text-xs leading-5 text-muted">
              Estimates only. The typical per-employee payroll figures are generic estimates of base-plus-per-employee pricing, not
              quotes from any provider.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
