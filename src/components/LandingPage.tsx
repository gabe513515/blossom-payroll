"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { launchOfferActive, launchPrice, PLANS } from "@/lib/plans";

const FEATURES = [
  { title: "Geofenced time clock", detail: "Clock-in, clock-out, meals, and breaks with worksite location checks." },
  { title: "Scheduling", detail: "Weekly shifts, coverage, and optional shift swap and drop for the team." },
  { title: "Offer letters", detail: "Send branded offers and collect onboarding details before the first day." },
  { title: "Handbooks", detail: "Share policies and keep acknowledgments with the employee record." },
  { title: "Pay stubs and W-2s", detail: "Printable stubs, year-to-date totals, and CPA export files." },
  { title: "Same-day setup", detail: "Create the company, add staff, and run payroll without a sales call." },
];

const FAQS = [
  {
    q: "What does Blossom calculate?",
    a: "Blossom calculates federal, state, Social Security, and Medicare withholding. The business remains responsible for filing and paying payroll taxes.",
  },
  {
    q: "Are there setup fees or a long-term contract?",
    a: "No. Plans are billed monthly, with no setup fee and no long-term contract.",
  },
  {
    q: "Can employees clock in from a phone?",
    a: "Yes. The same web app works in the browser and can be installed on Android, iPhone, or iPad.",
  },
];

function planForTeam(size: number) {
  if (size <= 15) return PLANS[0];
  if (size <= 50) return PLANS[1];
  return PLANS[2];
}

export function LandingPage() {
  const launch = launchOfferActive();
  const [teamSize, setTeamSize] = useState("12");
  const [currentBill, setCurrentBill] = useState("250");
  const size = Math.max(1, Number(teamSize) || 1);
  const bill = Math.max(0, Number(currentBill) || 0);
  const plan = planForTeam(size);
  const blossom = launch ? launchPrice(plan.monthlyPrice) : plan.monthlyPrice;
  const monthlySave = Math.max(0, bill - blossom);
  const annualSave = monthlySave * 12;
  const comparison = useMemo(
    () => [
      ["Published flat pricing", "Yes, $49 / $99 / $199", "Often quoted after a sales call"],
      ["Time tracking and shift tools", "Included", "Often sold as add-ons"],
      ["Same-day self-serve setup", "Yes", "Implementation projects are common"],
      ["Direct human support", "432-994-5563 · gabeespinoza66@gmail.com", "Ticket queues vary"],
      ["Long-term contract", "None", "Often required"],
      ["CPA and NACHA exports", "Instant CSV and ACH files", "Varies by package"],
    ],
    [],
  );

  return (
    <main className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Cherry blossom tree logo for Blossom Payroll" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover" priority />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
          <a href="#pricing" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Plans &amp; pricing
          </a>
          <Link href="/signin" className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Add your company
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white">
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">For small businesses</p>
              <h1 className="mt-3 font-display text-4xl leading-tight sm:text-6xl">Payroll pricing you can see before you sign up.</h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                Flat monthly plans at $49, $99, and $199. Geofenced time clock, breaks, scheduling, shift swaps and drops, offer letters, and handbooks are included. No setup fees and no long-term contract.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
                  Add Your Company
                </Link>
                <a href="#calculator" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
                  See your savings
                </a>
              </div>
            </div>
            <div className="grid place-items-center">
              <Image src="/blossom-logo.jpg" alt="Cherry blossom tree" width={300} height={300} className="h-48 w-48 rounded-[1.75rem] object-cover sm:h-64 sm:w-64" />
            </div>
          </div>
        </div>
      </section>

      <section id="calculator" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Savings calculator</h2>
        <p className="mt-2 text-sm text-muted">Enter your team size and current monthly payroll bill to compare it with the matching Blossom flat-rate tier.</p>
        <div className="mt-4 grid gap-3 rounded-3xl border border-line bg-white p-5 md:grid-cols-2">
          <label className="text-sm">
            Team size
            <input className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3" value={teamSize} onChange={(event) => setTeamSize(event.target.value)} />
          </label>
          <label className="text-sm">
            Current monthly payroll bill
            <input className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3" value={currentBill} onChange={(event) => setCurrentBill(event.target.value)} />
          </label>
          <p className="text-sm md:col-span-2">
            Matching plan: {plan.name} at ${blossom.toFixed(2)} / month. Monthly savings ${monthlySave.toFixed(2)}. Annual savings ${annualSave.toFixed(2)}.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Blossom Payroll vs. traditional enterprise payroll providers</h2>
        <div className="mt-4 overflow-x-auto rounded-3xl border border-line bg-white">
          <table className="min-w-[720px] w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th className="px-4 py-3">Topic</th>
                <th className="px-4 py-3">Blossom Payroll</th>
                <th className="px-4 py-3">Traditional enterprise payroll providers</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map((row) => (
                <tr key={row[0]} className="border-b border-line">
                  <td className="px-4 py-3 font-medium">{row[0]}</td>
                  <td className="px-4 py-3">{row[1]}</td>
                  <td className="px-4 py-3 text-muted">{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Plans &amp; pricing</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {PLANS.map((item) => {
            const price = launch ? launchPrice(item.monthlyPrice) : item.monthlyPrice;
            return (
              <article key={item.tier} className="rounded-3xl border border-line bg-white p-6">
                <h3 className="font-display text-2xl text-pine-deep">{item.name}</h3>
                <p className="mt-2 font-display text-4xl text-pine-deep">
                  ${price.toFixed(2)}
                  <span className="text-base text-muted"> / month</span>
                </p>
                <p className="mt-3 text-sm text-muted">{item.summary}</p>
                <Link href={`/signup?plan=${item.tier}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
                  Choose {item.name}
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Everything included</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <article key={feature.title} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{feature.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">FAQ</h2>
        <div className="mt-4 grid gap-3">
          {FAQS.map((item) => (
            <article key={item.q} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-medium">{item.q}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{item.a}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Blossom Payroll</p>
          <p>
            <Link href="/privacy" className="text-pine-deep">Privacy</Link>
            {" · "}
            <Link href="/terms" className="text-pine-deep">Terms</Link>
            {" · "}
            <a href="tel:432-994-5563" className="text-pine-deep">432-994-5563</a>
            {" · "}
            <a href="mailto:gabeespinoza66@gmail.com" className="text-pine-deep">gabeespinoza66@gmail.com</a>
          </p>
        </div>
      </footer>
    </main>
  );
}
