"use client";

import Link from "next/link";
import { useState } from "react";
import { blossomCost, COMPETITORS, estimateCompetitorCost } from "@/lib/compare-data";
import { LargeBusinessCallout } from "@/components/LargeBusinessCallout";
import { PLANS } from "@/lib/plans";

const SIZES = [
  { label: "1–15 employees", sample: 10, planIndex: 0 },
  { label: "16–50 employees", sample: 30, planIndex: 1 },
  { label: "51+ employees", sample: 75, planIndex: 2 },
];

function usd(amount: number): string {
  return "$" + Math.round(amount).toLocaleString("en-US");
}

/** Average estimated monthly cost across the typical per-person providers on /compare. */
function typicalMonthly(employees: number): number {
  const total = COMPETITORS.reduce((sum, comp) => sum + estimateCompetitorCost(comp, employees, "month"), 0);
  return total / COMPETITORS.length;
}

export function BusinessSizePricing({ id = "pick-your-size" }: { id?: string }) {
  const [index, setIndex] = useState(0);
  const choice = SIZES[index];
  const plan = PLANS[choice.planIndex];
  const blossom = blossomCost(choice.sample, "month");
  const typical = typicalMonthly(choice.sample);
  const annualSavings = Math.max(0, (typical - blossom) * 12);

  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-10 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="min-w-0 rounded-3xl border border-line bg-white p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div>
            <h2 id={id + "-title"} className="font-display text-2xl text-pine-deep sm:text-3xl">
              Pick your business size
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Some big payroll providers hide pricing behind a &ldquo;Get pricing&rdquo; form or a sales quote. Blossom Payroll shows your flat monthly price right here, with $0 per-employee fees.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="Business size">
              {SIZES.map((size, i) => {
                const active = i === index;
                return (
                  <button
                    key={size.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIndex(i)}
                    className={
                      "inline-flex min-h-12 items-center justify-center rounded-2xl border px-3 text-sm font-medium transition " +
                      (active
                        ? "border-pine bg-pine text-white"
                        : "border-line bg-paper text-pine-deep hover:border-pine")
                    }
                  >
                    {size.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rounded-2xl bg-paper p-5" aria-live="polite">
            <p className="text-xs uppercase tracking-wide text-muted">Blossom {plan.name}</p>
            <p className="mt-1 font-display text-5xl text-pine-deep">
              {usd(plan.monthlyPrice)}
              <span className="text-base font-normal text-muted">/month</span>
            </p>
            <p className="mt-1 text-sm text-muted">
              {usd(plan.annualPrice)}/year with annual billing · {choice.label}
            </p>
            <p className="mt-3 text-sm leading-6 text-pine-deep">
              Estimated savings vs. typical per-employee payroll for a {choice.sample}-person team:{" "}
              <span className="font-semibold">{usd(annualSavings)}/year</span>
            </p>
            <p className="mt-1 text-xs leading-5 text-muted">
              Typical cost is an illustrative estimate based on common industry base-plus-per-employee fee models, averaged from the examples on our comparison page (about {usd(typical)}/mo for {choice.sample} employees). Your current bill may differ.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href={`/signup?plan=${plan.tier}`} className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white hover:bg-pine-deep">
                Start now
              </Link>
              <a href="tel:4329945563" className="inline-flex min-h-12 items-center whitespace-nowrap rounded-full border border-line bg-white px-5 text-sm font-medium text-pine-deep">
                Call 432-994-5563 for your first month free
              </a>
            </div>
          </div>
        </div>
        {plan.tier === PLANS[2].tier ? (
          <div className="mt-6">
            <LargeBusinessCallout id={id + "-large-business"} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
