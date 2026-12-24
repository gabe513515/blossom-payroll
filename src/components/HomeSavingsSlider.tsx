"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  EXAMPLE_BASE_FEE,
  EXAMPLE_PER_PERSON_FEE,
  exampleProviderMonthly,
  formatMoney,
  planForTeamSize,
} from "@/lib/savings-calculator";
import { planEmployeeLimitLabel } from "@/lib/plans";

const POS_MONTHLY = 100;

export function HomeSavingsSlider({ id = "savings-by-team-size" }: { id?: string }) {
  const [teamSize, setTeamSize] = useState(20);
  const [includePos, setIncludePos] = useState(false);
  const sliderId = useId();

  const plan = planForTeamSize(teamSize);
  const blossomMonthly = plan.monthlyPrice + (includePos ? POS_MONTHLY : 0);
  const typicalMonthly = exampleProviderMonthly(teamSize, EXAMPLE_BASE_FEE, EXAMPLE_PER_PERSON_FEE);
  const monthlySavings = Math.round((typicalMonthly - blossomMonthly) * 100) / 100;
  const annualSavings = Math.round(monthlySavings * 12 * 100) / 100;
  const maxBar = Math.max(typicalMonthly, blossomMonthly, 1);

  function setSize(value: number) {
    if (!Number.isFinite(value)) return;
    setTeamSize(Math.min(100, Math.max(1, Math.round(value))));
  }

  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
        See what flat-rate payroll saves your team
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        Move the slider to your headcount. Blossom charges one flat monthly price for the whole company. The comparison uses a
        typical per-employee payroll price of {formatMoney(EXAMPLE_BASE_FEE)} a month plus {formatMoney(EXAMPLE_PER_PERSON_FEE)} per
        person.
      </p>

      <div className="mt-4 grid gap-4 rounded-3xl border border-line bg-white p-5 sm:p-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="grid content-start gap-4">
          <div>
            <div className="flex items-end justify-between gap-3">
              <label htmlFor={sliderId} className="text-sm font-medium text-pine-deep">
                Number of employees
              </label>
              <input
                type="number"
                min={1}
                max={100}
                inputMode="numeric"
                aria-label="Number of employees"
                className="min-h-11 w-24 rounded-2xl border border-line px-3 text-right text-base"
                value={teamSize}
                onChange={(event) => setSize(Number(event.target.value))}
              />
            </div>
            <input
              id={sliderId}
              type="range"
              min={1}
              max={100}
              step={1}
              value={teamSize}
              onChange={(event) => setSize(Number(event.target.value))}
              className="mt-3 h-11 w-full accent-[#1f3d33]"
            />
            <div className="flex justify-between text-xs text-muted">
              <span>1</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={includePos}
              onChange={(event) => setIncludePos(event.target.checked)}
            />
            Include Blossom POS (+{formatMoney(POS_MONTHLY)}/mo flat)
          </label>
          <p className="text-sm text-muted">
            Matching plan: <strong className="text-pine-deep">{plan.name}</strong> ({planEmployeeLimitLabel(plan).toLowerCase()})
          </p>
        </div>

        <div className="grid content-start gap-3" aria-live="polite">
          <div>
            <div className="flex items-center justify-between text-sm">
              <span>Blossom Payroll{includePos ? " + POS" : ""}</span>
              <strong className="text-pine-deep">{formatMoney(blossomMonthly)} / month</strong>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-paper">
              <div className="h-full rounded-full bg-pine" style={{ width: (blossomMonthly / maxBar) * 100 + "%" }} />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-sm">
              <span>Typical per-employee pricing</span>
              <strong>{formatMoney(typicalMonthly)} / month</strong>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-paper">
              <div className="h-full rounded-full bg-[#c9a27a]" style={{ width: (typicalMonthly / maxBar) * 100 + "%" }} />
            </div>
          </div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-[#f4f8ff] p-4">
              <p className="text-xs uppercase tracking-wide text-muted">Monthly difference</p>
              <p className="mt-1 font-display text-3xl text-pine-deep">
                {monthlySavings >= 0 ? formatMoney(monthlySavings) : "-" + formatMoney(-monthlySavings)}
              </p>
              <p className="text-xs text-muted">{monthlySavings >= 0 ? "less per month with Blossom" : "more per month with Blossom"}</p>
            </div>
            <div className="rounded-2xl bg-[#f4f8ff] p-4">
              <p className="text-xs uppercase tracking-wide text-muted">Yearly difference</p>
              <p className="mt-1 font-display text-3xl text-pine-deep">
                {annualSavings >= 0 ? formatMoney(annualSavings) : "-" + formatMoney(-annualSavings)}
              </p>
              <p className="text-xs text-muted">{annualSavings >= 0 ? "less per year with Blossom" : "more per year with Blossom"}</p>
            </div>
          </div>
          <p className="text-xs leading-5 text-muted">
            Estimate only. The typical price is an example of base-plus-per-person pricing, not a quote from any provider.
          </p>
          <Link
            href={"/signup?plan=" + plan.tier}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
          >
            Start with {plan.name}
          </Link>
        </div>
      </div>
    </section>
  );
}
