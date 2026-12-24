"use client";

import Link from "next/link";
import { useState } from "react";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import type { BillingInterval } from "@/lib/billing-interval";
import { planEmployeeLimitLabel } from "@/lib/plans";
import {
  blossomCost,
  clampFee,
  clampTeamSize,
  estimateSavings,
  EXAMPLE_BASE_FEE,
  EXAMPLE_PER_PERSON_FEE,
  exampleProviderCost,
  formatMoney,
  MAX_TEAM_SIZE,
  signupHref,
  TAGLINE,
} from "@/lib/savings-calculator";

const INCLUDED = [
  "Geofenced time clock with meals and breaks",
  "Scheduling, shift swaps, and shift drops",
  "Payroll estimates, printable pay stubs, and year-end totals",
  "Dedicated Employee Portal — no company setup required for staff",
  "Offer letters, handbooks, and the Operations Templates Library",
];

const fieldClass = "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base outline-none focus:border-pine";

export function SavingsCalculator() {
  const [teamSize, setTeamSize] = useState(12);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [includePos, setIncludePos] = useState(false);
  const [baseFee, setBaseFee] = useState(String(EXAMPLE_BASE_FEE));
  const [perPersonFee, setPerPersonFee] = useState(String(EXAMPLE_PER_PERSON_FEE));

  const parsedBase = clampFee(baseFee, EXAMPLE_BASE_FEE);
  const parsedPerPerson = clampFee(perPersonFee, EXAMPLE_PER_PERSON_FEE);

  const estimate = estimateSavings({
    teamSize,
    interval,
    includePos,
    baseFee: parsedBase,
    perPersonFee: parsedPerPerson,
  });
  const period = interval === "year" ? "year" : interval === "semimonthly" ? "2 weeks" : "month";
  const { plan } = estimate;

  const monthlyBlossom = blossomCost(plan, "month", includePos);
  const annualBlossom = blossomCost(plan, "year", includePos);
  const annualBillingSavings = monthlyBlossom * 12 - annualBlossom;
  const illustrativeAnnualModel = exampleProviderCost(teamSize, parsedBase, parsedPerPerson, "year");
  const illustrativeAnnualSavings = Math.round((illustrativeAnnualModel - annualBlossom) * 100) / 100;

  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
        <label className="block text-sm font-medium text-pine-deep" htmlFor="calc-team">
          How many people are on your team?
        </label>
        <div className="mt-2 flex items-center gap-3">
          <input
            id="calc-team-slider"
            type="range"
            min={1}
            max={150}
            value={Math.min(150, teamSize)}
            onChange={(e) => setTeamSize(clampTeamSize(e.target.value))}
            className="h-11 flex-1 accent-[#0d3f8f]"
            aria-label="Team size slider"
          />
          <input
            id="calc-team"
            type="number"
            min={1}
            max={MAX_TEAM_SIZE}
            inputMode="numeric"
            className="min-h-11 w-24 rounded-2xl border border-line px-3 text-base"
            value={teamSize}
            onChange={(e) => setTeamSize(clampTeamSize(e.target.value))}
          />
        </div>

        <div className="mt-5">
          <p className="text-sm font-medium text-pine-deep">Billing</p>
          <div className="mt-2">
            <BillingIntervalToggle value={interval} onChange={setInterval} id="calc-interval" />
          </div>
        </div>

        <label className="mt-5 flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 accent-[#0d3f8f]"
            checked={includePos}
            onChange={(e) => setIncludePos(e.target.checked)}
          />
          <span>
            <span className="font-medium text-pine-deep">Add Blossom POS</span>
            <span className="block text-muted">Register, profit and loss, and daily restock for $100/month or $1,000/year.</span>
          </span>
        </label>

        <details className="mt-5 rounded-2xl bg-paper p-4 text-sm">
          <summary className="cursor-pointer font-medium text-pine-deep">Adjust the illustrative comparison</summary>
          <p className="mt-2 leading-6 text-muted">
            Common base-plus-per-employee payroll fee models charge a monthly base fee (default $45) plus a per-employee
            fee (default $8/employee/mo). These are illustrative estimates — not a quote from any specific provider. Put
            in numbers from your own bill to compare.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              Illustrative base fee / mo
              <input className={fieldClass} inputMode="decimal" value={baseFee} onChange={(e) => setBaseFee(e.target.value)} />
            </label>
            <label>
              Illustrative per-employee / mo
              <input className={fieldClass} inputMode="decimal" value={perPersonFee} onChange={(e) => setPerPersonFee(e.target.value)} />
            </label>
          </div>
        </details>
      </div>

      <div className="grid gap-4">
        <article className="rounded-3xl border-2 border-pine bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
              Recommended Plan &amp; Annual Savings
            </p>
            <span className="rounded-full bg-[#f4f8ff] px-3 py-1 text-xs font-semibold text-pine">
              {planEmployeeLimitLabel(plan)}
            </span>
          </div>
          <h2 className="mt-1 font-display text-3xl text-pine-deep">
            {plan.name}
            {includePos ? " + Blossom POS" : ""}
          </h2>
          <p className="mt-2 font-display text-4xl text-pine-deep">
            {formatMoney(estimate.blossom)}
            <span className="text-base text-muted"> / {period}</span>
          </p>

          <dl className="mt-4 grid gap-2.5 text-sm sm:grid-cols-2">
            <div className={`rounded-2xl border p-3 ${interval === "month" ? "border-pine bg-[#f4f8ff]" : "border-line bg-paper"}`}>
              <dt className="text-xs uppercase tracking-wide text-muted">Monthly billing</dt>
              <dd className="mt-1 font-display text-2xl text-pine-deep">
                {formatMoney(monthlyBlossom)}
                <span className="text-sm text-muted"> / mo</span>
              </dd>
              <p className="mt-0.5 text-xs text-muted">No long-term contract</p>
            </div>
            <div className={`rounded-2xl border p-3 ${interval === "year" ? "border-pine bg-[#f4f8ff]" : "border-line bg-paper"}`}>
              <dt className="text-xs uppercase tracking-wide text-copper">Annual billing · Save 2 months</dt>
              <dd className="mt-1 font-display text-2xl text-pine-deep">
                {formatMoney(annualBlossom)}
                <span className="text-sm text-muted"> / yr</span>
              </dd>
              <p className="mt-0.5 text-xs text-muted">
                Saves {formatMoney(annualBillingSavings)}/yr vs. monthly
              </p>
            </div>
          </dl>

          <p className="mt-3 text-sm text-muted">{plan.summary}</p>
          <ul className="mt-3 grid gap-1 text-sm text-muted">
            {INCLUDED.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Link
              href={signupHref(plan, interval, includePos)}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-6 text-sm font-semibold text-white"
            >
              Start with {plan.name}
            </Link>
            <a
              href="tel:4329945563"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-copper/40 bg-[#fff7fb] px-5 text-sm font-semibold text-copper"
            >
              Talk to us at 432-994-5563
            </a>
            <Link
              href="/#walkthrough"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-paper px-5 text-sm font-medium text-pine-deep"
            >
              Request walkthrough
            </Link>
          </div>
        </article>

        <article className="rounded-3xl border border-line bg-paper p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
            Illustrative annual savings estimate
          </p>
          <p className="mt-2 text-sm leading-6 text-muted">
            Illustrative estimates of common base-plus-per-employee fee models: {formatMoney(parsedBase)} base +{" "}
            {formatMoney(parsedPerPerson)}/employee/mo for {teamSize} {teamSize === 1 ? "person" : "people"}
            {interval === "year" ? ", times 12 for a year" : ""}. These are illustrative estimates, not a quote from any
            specific provider.
          </p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-2xl bg-white p-3">
              <dt className="text-muted">Illustrative per-employee model</dt>
              <dd className="font-display text-2xl text-pine-deep">
                {formatMoney(estimate.example)} <span className="text-sm text-muted">/ {period}</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-white p-3">
              <dt className="text-muted">Blossom Payroll ({plan.name})</dt>
              <dd className="font-display text-2xl text-pine-deep">
                {formatMoney(estimate.blossom)} <span className="text-sm text-muted">/ {period}</span>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-base font-medium text-pine-deep">
            {estimate.difference > 0
              ? `In this illustrative estimate, Blossom costs ${formatMoney(estimate.difference)} less per ${period}${
                  interval === "month" && illustrativeAnnualSavings > 0
                    ? ` (up to ${formatMoney(illustrativeAnnualSavings)}/year less on annual billing).`
                    : "."
                }`
              : estimate.difference < 0
                ? `In this illustrative estimate, the per-employee model comes out ${formatMoney(-estimate.difference)} less per ${period}.`
                : `In this illustrative estimate, both come out the same per ${period}.`}
          </p>
          <p className="mt-3 font-display text-xl text-pine-deep">{TAGLINE}</p>
        </article>
      </div>
    </div>
  );
}
