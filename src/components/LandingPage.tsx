import Image from "next/image";
import Link from "next/link";
import { launchOfferActive, launchPrice, PLANS } from "@/lib/plans";

const SERVICES = [
  { title: "Payroll", detail: "Choose weekly or biweekly payroll, review the register, mark pay complete, and export the CSV." },
  { title: "Team scheduling", detail: "Build the weekly shift schedule, cover open shifts, and spot overtime risk before the week starts." },
  { title: "Timesheets", detail: "Collect clock-in, clock-out, breaks, and tips, then approve or flag hours." },
  { title: "Employee management", detail: "Keep every employee's record, pay stubs, year-to-date wages, and W-2 in one place, with their own staff login." },
  { title: "Benefits and 401(k)", detail: "Share medical, dental, time off, and meal benefits. If an employee contributes, the company adds 3%." },
  { title: "Hiring and HR", detail: "Post jobs, move candidates, finish onboarding, and keep the handbook and policies in one place." },
];

const STEPS = [
  { title: "Pick your plan", detail: "Compare every plan and price below and choose the one that fits your team." },
  { title: "Add your company & create your login", detail: "Enter your company name, choose the industry, and create your login. Your company's workspace is private to you." },
  { title: "Run payroll in minutes", detail: "Add your employees, build the schedule, approve timesheets, and run payroll from one dashboard." },
];

const REASONS = [
  { title: "Affordable", detail: "Simple monthly plans starting at a flat price, with no setup fees and no long-term contract." },
  { title: "Fast", detail: "Create your account, add your company, and start scheduling and running payroll the same day." },
  { title: "Easy", detail: "Payroll, scheduling, timesheets, and employee records in one clear app your team can learn quickly." },
];

function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-pine" fill="currentColor">
      <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
    </svg>
  );
}

export function LandingPage() {
  const launch = launchOfferActive();
  return (
    <main className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll"
            width={56}
            height={56}
            className="h-14 w-14 rounded-2xl object-cover"
            priority
          />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
          <a href="#pricing" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-line bg-white px-4 text-sm text-pine-deep sm:border-0 sm:bg-transparent">
            Plans &amp; pricing
          </a>
          <Link href="/signin" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-line bg-white px-4 text-sm text-pine-deep sm:border-0 sm:bg-transparent">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-pine px-4 text-sm font-medium text-white">
            Add your company
          </Link>
        </nav>
      </header>

      {/* Hero: first thing companies see */}
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-2 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white shadow-[0_12px_40px_rgba(13,63,143,0.16)]">
          <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#e2558a,#1a6fe0)]" />
          <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_0.75fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">
                For companies looking to switch payroll providers
              </p>
              <h1 className="mt-3 font-display text-4xl leading-tight sm:text-6xl">
                Switch to Blossom Payroll. It&apos;s affordable, fast, and easy.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
                Moving your company to a new payroll service shouldn&apos;t be complicated. With Blossom Payroll, any company can
                create its own account and run payroll, team scheduling, timesheets, and employee management all in one place.
              </p>
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Why companies switch">
                {["Affordable", "Fast", "Easy"].map((word) => (
                  <li key={word} className="rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-sm font-semibold">
                    {word}
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href="/signup"
                  className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep hover:bg-[#ffe3ee]"
                >
                  Switch to Blossom Payroll: Add Your Company
                </Link>
                <a
                  href="#pricing"
                  className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white hover:bg-white/10"
                >
                  View Plans &amp; Pricing
                </a>
              </div>
              {launch ? (
                <p className="mt-4 text-sm text-white/80">
                  Christmas special: new employers who start December 21&ndash;26, 2026 get 50% off their first month.
                </p>
              ) : null}
            </div>
            <div className="grid place-items-center">
              <Image
                src="/blossom-logo.jpg"
                alt="Cherry blossom tree"
                width={300}
                height={300}
                className="h-48 w-48 rounded-[1.75rem] object-cover sm:h-64 sm:w-64"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Why switch */}
      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Why switch to Blossom Payroll</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {REASONS.map((reason) => (
            <article key={reason.title} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{reason.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{reason.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {/* How switching works */}
      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">How switching works</h2>
        <ol className="mt-5 grid gap-3 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-3xl border border-line bg-white p-5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-pine text-sm font-semibold text-white">
                {index + 1}
              </span>
              <h3 className="mt-3 font-display text-2xl text-pine-deep">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{step.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Plans & pricing */}
      <section id="pricing" className="mx-auto max-w-6xl scroll-mt-6 px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Plans &amp; pricing</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Transparent monthly pricing. Every plan includes payroll, scheduling, timesheets, and employee management.
          Compare the plans, pick the one you want, and add your company.
        </p>
        {launch ? (
          <p className="mt-3 inline-block rounded-2xl bg-[#ffe3ee] px-4 py-2 text-sm text-pine-deep">
            Launch offer: 50% off the first month for companies that start December 21&ndash;26, 2026.
          </p>
        ) : null}
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const price = launch ? launchPrice(plan.monthlyPrice) : plan.monthlyPrice;
            const featured = plan.tier === "growth";
            const includes = [
              plan.employeeLimit == null ? "Unlimited employees" : `Up to ${plan.employeeLimit} employees`,
              "Payroll runs, pay stubs, and W-2s",
              "Team scheduling and timesheets",
              "Employee records and staff logins",
              plan.tier === "starter" ? "Benefits and HR basics" : "Benefits, 401(k), hiring, and HR",
            ];
            return (
              <article
                key={plan.tier}
                className={`flex flex-col rounded-3xl border bg-white p-6 ${featured ? "border-pine shadow-[0_12px_40px_rgba(13,63,143,0.12)]" : "border-line"}`}
              >
                {featured ? (
                  <p className="mb-2 self-start rounded-full bg-pine px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-white">
                    Most popular
                  </p>
                ) : null}
                <h3 className="font-display text-2xl text-pine-deep">{plan.name}</h3>
                <p className="mt-2 font-display text-4xl text-pine-deep">
                  ${price.toFixed(2)}
                  <span className="text-base text-muted"> / month</span>
                </p>
                {launch ? (
                  <p className="mt-1 text-sm text-muted">First month only. Then ${plan.monthlyPrice.toFixed(2)} / month.</p>
                ) : (
                  <p className="mt-1 text-sm text-muted">Billed monthly.</p>
                )}
                <p className="mt-3 text-sm leading-6 text-muted">{plan.summary}</p>
                <ul className="mt-3 grid gap-2 text-sm text-ink">
                  {includes.map((item) => (
                    <li key={item} className="flex gap-2">
                      <Check />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/signup?plan=${plan.tier}`}
                  className={`mt-6 inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-semibold ${
                    featured ? "bg-pine text-white" : "border border-pine bg-white text-pine-deep"
                  }`}
                >
                  Choose {plan.name} &amp; Add Your Company
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      {/* Everything in one place */}
      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Everything your company needs, in one place</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Each company gets its own private workspace. Your employees, schedules, timesheets, and payroll records stay separate
          from every other company on Blossom Payroll.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((service) => (
            <article key={service.title} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{service.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{service.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="rounded-[2rem] border border-line bg-white p-6 text-center sm:p-10">
          <h2 className="font-display text-3xl text-pine-deep">Ready to switch?</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-muted">
            Add your company and create your login in a couple of minutes. Affordable, fast, and easy.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
              Add Your Company &amp; Create Your Login
            </Link>
            <a href="#pricing" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-6 text-sm text-pine-deep">
              View Plans &amp; Pricing
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>Blossom Payroll</p>
            <p>
              <a href="#pricing" className="text-pine-deep">Plans &amp; pricing</a>
              {" · "}
              <Link href="/signin" className="text-pine-deep">Sign in</Link>
              {" · "}
              <Link href="/signup" className="text-pine-deep">Add your company</Link>
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <Link href="/privacy" className="text-pine-deep">Privacy</Link>
              {" · "}
              <Link href="/terms" className="text-pine-deep">Terms</Link>
            </p>
            <p>
              <a href="tel:4329945563" className="text-pine-deep">432-994-5563</a>
              {" · "}
              <a href="mailto:gabeespinoza66@gmail.com" className="text-pine-deep">gabeespinoza66@gmail.com</a>
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}
