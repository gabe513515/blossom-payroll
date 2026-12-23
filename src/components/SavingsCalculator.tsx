"use client";

import Link from "next/link";
import { useState } from "react";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import type { BillingInterval } from "@/lib/billing-interval";
import { planEmployeeLimitLabel } from "@/lib/plans";
import {
  clampFee,
  clampTeamSize,
  estimateSavings,
  EXAMPLE_BASE_FEE,
  EXAMPLE_PER_PERSON_FEE,
  formatMoney,
  MAX_TEAM_SIZE,
  signupHref,
  TAGLINE,
} from "@/lib/savings-calculator";

const INCLUDED = [
  "Geofenced time clock with meals and breaks",
  "Scheduling, shift swaps, and shift drops",
  "Payroll estimates, printable pay stubs, and year-end totals",
  "Offer letters, handbooks, and the Operations Templates Library",
];

const fieldClass = "mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base outline-none focus:border-pine";

export function SavingsCalculator() {
  const [teamSize, setTeamSize] = useState(12);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [includePos, setIncludePos] = useState(false);
  const [baseFee, setBaseFee] = useState(String(EXAMPLE_BASE_FEE));
  const [perPersonFee, setPerPersonFee] = useState(String(EXAMPLE_PER_PERSON_FEE));

  const estimate = estimateSavings({
    teamSize,
    interval,
    includePos,
    baseFee: clampFee(baseFee, EXAMPLE_BASE_FEE),
    perPersonFee: clampFee(perPersonFee, EXAMPLE_PER_PERSON_FEE),
  });
  const period = interval === "year" ? "year" : "month";
  const { plan } = estimate;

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
          <summary className="cursor-pointer font-medium text-pine-deep">Adjust the example comparison</summary>
          <p className="mt-2 leading-6 text-muted">
            Many payroll providers charge a monthly base fee plus a fee for each person. These are example numbers, not a quote from any company. Put in the numbers from your own bill or quote.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              Example base fee per month
              <input className={fieldClass} inputMode="decimal" value={baseFee} onChange={(e) => setBaseFee(e.target.value)} />
            </label>
            <label>
              Example fee per person per month
              <input className={fieldClass} inputMode="decimal" value={perPersonFee} onChange={(e) => setPerPersonFee(e.target.value)} />
            </label>
          </div>
        </details>
      </div>

      <div className="grid gap-4">
        <article className="rounded-3xl border-2 border-pine bg-white p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Your Blossom Payroll plan</p>
          <h2 className="mt-1 font-display text-3xl text-pine-deep">
            {plan.name}
            {includePos ? " + Blossom POS" : ""}
          </h2>
          <p className="mt-2 font-display text-4xl text-pine-deep">
            {formatMoney(estimate.blossom)}
            <span className="text-base text-muted"> / {period}</span>
          </p>
          {interval === "year" ? (
            <p className="mt-1 text-sm text-muted">About {formatMoney(estimate.blossomMonthlyEquivalent)} a month. Annual billing saves 2 months.</p>
          ) : (
            <p className="mt-1 text-sm text-muted">
              {formatMoney(plan.monthlyPrice)}/mo or {formatMoney(plan.annualPrice)}/yr for payroll
              {includePos ? ", plus POS" : ""}.
            </p>
          )}
          <p className="mt-3 text-sm font-medium text-pine-deep">{planEmployeeLimitLabel(plan)}</p>
          <p className="mt-1 text-sm text-muted">{plan.summary}</p>
          <ul className="mt-3 grid gap-1 text-sm text-muted">
            {INCLUDED.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
          <Link
            href={signupHref(plan, interval, includePos)}
            className="mt-5 inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white"
          >
            Start with {plan.name}
          </Link>
        </article>

        <article className="rounded-3xl border border-line bg-paper p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Illustrative comparison</p>
          <p className="mt-2 text-sm leading-6 text-muted">
            Example per-employee pricing: {formatMoney(clampFee(baseFee, EXAMPLE_BASE_FEE))} base +{" "}
            {formatMoney(clampFee(perPersonFee, EXAMPLE_PER_PERSON_FEE))} per person, per month
            {interval === "year" ? ", times 12 for a year" : ""}. This is an example estimate, not a quote from any provider.
          </p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-2xl bg-white p-3">
              <dt className="text-muted">Example per-employee provider</dt>
              <dd className="font-display text-2xl text-pine-deep">
                {formatMoney(estimate.example)} <span className="text-sm text-muted">/ {period}</span>
              </dd>
            </div>
            <div className="rounded-2xl bg-white p-3">
              <dt className="text-muted">Blossom Payroll</dt>
              <dd className="font-display text-2xl text-pine-deep">
                {formatMoney(estimate.blossom)} <span className="text-sm text-muted">/ {period}</span>
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-base font-medium text-pine-deep">
            {estimate.difference > 0
              ? "In this example, Blossom costs " + formatMoney(estimate.difference) + " less per " + period + "."
              : estimate.difference < 0
                ? "In this example, the per-employee pricing comes out " + formatMoney(-estimate.difference) + " less per " + period + "."
                : "In this example, both come out the same per " + period + "."}
          </p>
          <p className="mt-3 font-display text-xl text-pine-deep">{TAGLINE}</p>
        </article>
      </div>
    </div>
  );
}
