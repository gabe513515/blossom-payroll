"use client";

import Link from "next/link";
import { useState } from "react";
import { intervalSuffix, type BillingInterval } from "@/lib/billing-interval";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import {
  blossomCost,
  blossomPlanForHeadcount,
  COMPETITORS,
  estimateCompetitorCost,
  FEATURE_MATRIX,
} from "@/lib/compare-data";

function usd(amount: number): string {
  return "$" + Math.round(amount).toLocaleString("en-US");
}

export function CompareDesk() {
  const [teamSize, setTeamSize] = useState(15);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const annual = interval === "year";
  const unit = intervalSuffix(interval).replace("/ ", "/");
  const plan = blossomPlanForHeadcount(teamSize);
  const blossomPrice = blossomCost(teamSize, interval);

  return (
    <div className="grid min-w-0 gap-8 [&>*]:min-w-0">
      <section className="min-w-0 rounded-3xl border border-line bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Interactive cost check</p>
            <h2 className="mt-1 font-display text-2xl text-pine-deep sm:text-3xl">
              Compare your team size side by side
            </h2>
          </div>
          <BillingIntervalToggle value={interval} onChange={setInterval} />
        </div>

        <div className="mt-5 grid gap-4 rounded-2xl bg-paper p-4 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <label htmlFor="compare-team-size" className="block text-sm font-medium text-pine-deep">
              How many employees do you pay? <span className="text-copper">{teamSize} {teamSize === 1 ? "employee" : "employees"}</span>
            </label>
            <input
              id="compare-team-size"
              type="range"
              min={1}
              max={100}
              value={teamSize}
              onChange={(event) => setTeamSize(Number(event.target.value))}
              className="mt-3 w-full accent-pine"
            />
            <div className="mt-1 flex justify-between text-xs text-muted">
              <span>1</span>
              <span>15 (Starter)</span>
              <span>50 (Growth)</span>
              <span>100+ (Scale)</span>
            </div>
          </div>
          <div className="rounded-2xl border border-pine/20 bg-white px-4 py-3 text-left sm:text-right">
            <p className="text-xs uppercase tracking-wide text-muted">Blossom {plan.name}</p>
            <p className="font-display text-3xl text-pine-deep">
              {usd(blossomPrice)}
              <span className="text-sm font-normal text-muted">{unit}</span>
            </p>
            <p className="text-xs text-muted">Flat rate, $0 per extra hire</p>
          </div>
        </div>

        <p className="mt-4 text-xs text-muted sm:hidden">Swipe the table sideways to see every column.</p>
        <div className="mt-2 overflow-x-auto max-w-full">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="py-3 pr-4">Pricing model compared</th>
                <th className="py-3 pr-4">Pricing model</th>
                <th className="py-3 pr-4">Estimated cost ({teamSize} staff)</th>
                <th className="py-3 pr-4">Difference vs Blossom</th>
                <th className="py-3">Time clock &amp; scheduling</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line bg-paper/70 font-medium">
                <td className="py-3 pr-4 text-pine-deep">Blossom Payroll ({plan.name})</td>
                <td className="py-3 pr-4">Flat {usd(plan.monthlyPrice)}/mo ({usd(plan.annualPrice)}/yr)</td>
                <td className="py-3 pr-4 text-pine-deep">{usd(blossomPrice)}{unit}</td>
                <td className="py-3 pr-4 text-pine">Baseline</td>
                <td className="py-3">Included in every plan</td>
              </tr>
              {COMPETITORS.map((comp) => {
                const est = estimateCompetitorCost(comp, teamSize, interval);
                const diff = est - blossomPrice;
                return (
                  <tr key={comp.id} className="border-b border-line">
                    <td className="py-3 pr-4 font-medium text-ink">
                      {comp.name}
                      <span className="block text-xs font-normal text-muted">{comp.taxFilingNote}</span>
                    </td>
                    <td className="py-3 pr-4 text-muted">{comp.pricingModel}</td>
                    <td className="py-3 pr-4 font-medium">{usd(est)}{unit}</td>
                    <td className="py-3 pr-4">
                      {diff > 0 ? (
                        <span className="font-medium text-pine">Save {usd(diff)}{unit} with Blossom</span>
                      ) : diff === 0 ? (
                        <span className="text-muted">Same base price</span>
                      ) : (
                        <span className="text-muted">{usd(Math.abs(diff))}{unit} lower before add-ons</span>
                      )}
                    </td>
                    <td className="py-3 text-muted">{comp.timeClockAndScheduling}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs leading-5 text-muted">
          Comparison figures above are illustrative estimates based on common industry base-plus-per-employee fee models (for example, about $40 to $50 base plus $6 to $12 per employee per month), not quotes from or prices of any specific company. Some providers quote custom fees that can include extra per-run, W-2, or timekeeping charges. Blossom Payroll estimates tax withholding and creates CPA and NACHA/ACH exports, while your business or its CPA files and pays payroll taxes. Automated direct deposit and automated tax filing through Check are not live yet.
        </p>
      </section>

      <section className="min-w-0 rounded-3xl border border-line bg-white p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Feature by feature</p>
        <h2 className="mt-1 font-display text-2xl text-pine-deep sm:text-3xl">
          What comes in every flat Blossom Payroll plan
        </h2>
        <p className="mt-3 text-xs text-muted sm:hidden">Swipe the table sideways to see every column.</p>
        <div className="mt-2 overflow-x-auto max-w-full">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="py-3 pr-4">What matters day to day</th>
                <th className="py-3 pr-4 text-pine-deep">Blossom Payroll</th>
                <th className="py-3">Typical per-person payroll platforms</th>
              </tr>
            </thead>
            <tbody>
              {FEATURE_MATRIX.map((row) => (
                <tr key={row.feature} className="border-b border-line align-top">
                  <td className="py-3 pr-4 font-medium text-ink">{row.feature}</td>
                  <td className="py-3 pr-4 text-pine-deep">{row.blossom}</td>
                  <td className="py-3 text-muted">{row.typical}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white"
          >
            Start with Blossom Payroll
          </Link>
          <Link
            href="/calculator"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep"
          >
            Enter your exact current bill
          </Link>
          <Link
            href="/trust"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep"
          >
            Read our Trust &amp; Compliance page
          </Link>
        </div>
      </section>
    </div>
  );
}
