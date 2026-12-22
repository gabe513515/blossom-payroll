import Image from "next/image";
import Link from "next/link";
import { launchOfferActive, launchPrice, PLANS } from "@/lib/plans";

const SERVICES = [
  { title: "Scheduling", detail: "Build the weekly shift schedule, cover open shifts, and spot overtime risk before the week starts." },
  { title: "Timesheets", detail: "Collect clock-in, clock-out, breaks, and tips, then approve or flag hours." },
  { title: "Payroll", detail: "Run biweekly or daily payroll, review the register, mark pay complete, and export the CSV." },
  { title: "Pay stubs and W-2s", detail: "Give each employee their pay stubs, year-to-date wages, and W-2 from the same record." },
  { title: "Benefits and 401(k)", detail: "Share medical, dental, time off, and meal benefits. If an employee contributes, the company adds 3%." },
  { title: "Hiring and HR", detail: "Post jobs, move candidates, finish onboarding, and keep the handbook and policies in one place." },
];

export function LandingPage() {
  return (
    <main className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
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
        <nav className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Link href="/signin" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-line bg-white px-4 text-sm text-pine-deep sm:border-0 sm:bg-transparent">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-pine px-4 text-sm font-medium text-white">
            Create account
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-5xl px-4 pb-6 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-pine-deep text-white shadow-[0_12px_40px_rgba(13,63,143,0.16)]">
          <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#e2558a,#1a6fe0)]" />
          <div className="p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Christmas special</p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl">50% off Blossom Payroll Services</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/80">
              New employers who start Blossom Payroll from December 21 through December 26, 2026 pay half the monthly plan price on the first invoice.
              The offer covers scheduling, timesheets, payroll, pay stubs, W-2s, the 401(k), benefits, hiring, and HR.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl items-center gap-8 px-4 pb-12 pt-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employer payroll</p>
          <h1 className="mt-3 font-display text-5xl leading-tight text-pine-deep sm:text-6xl">
            Payroll, schedules, and staff records in one place
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-muted">
            Blossom Payroll is the employer app for scheduling, timesheets, payroll, pay stubs, benefits, hiring, and HR.
            Each company keeps its own records. Owners, managers, and employees sign in with their own account.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-medium text-white">
              Create an employer account
            </Link>
            <Link href="/signin" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm text-pine-deep">
              Sign in
            </Link>
          </div>
        </div>
        <div className="overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_12px_40px_rgba(13,63,143,0.08)]">
          <div className="h-2 bg-[linear-gradient(90deg,#1a6fe0,#5b9dff,#e2558a)]" />
          <div className="grid place-items-center p-8">
            <Image
              src="/blossom-logo.jpg"
              alt="Cherry blossom tree"
              width={280}
              height={280}
              className="h-56 w-56 rounded-[1.75rem] object-cover sm:h-64 sm:w-64"
            />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">Monthly plans</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Transparent monthly pricing for employers. The launch offer takes 50% off the first month.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {PLANS.map((plan) => {
            const launch = launchOfferActive();
            const price = launch ? launchPrice(plan.monthlyPrice) : plan.monthlyPrice;
            return (
              <article key={plan.tier} className="rounded-3xl border border-line bg-white p-5">
                <h3 className="font-display text-2xl text-pine-deep">{plan.name}</h3>
                <p className="mt-2 font-display text-3xl text-pine-deep">
                  ${price.toFixed(2)}
                  <span className="text-base text-muted"> / month</span>
                </p>
                {launch ? <p className="mt-1 text-sm text-muted">50% off the first month. Regular price ${plan.monthlyPrice.toFixed(2)}.</p> : null}
                <p className="mt-2 text-sm leading-6 text-muted">
                  {plan.employeeLimit == null ? "Unlimited employees." : `Up to ${plan.employeeLimit} employees.`} {plan.summary}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <h2 className="font-display text-3xl text-pine-deep">What employers can run</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {SERVICES.map((service) => (
            <article key={service.title} className="rounded-3xl border border-line bg-white p-5">
              <h3 className="font-display text-2xl text-pine-deep">{service.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{service.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Blossom Payroll</p>
          <p>
            <Link href="/signin" className="text-pine-deep">Sign in</Link>
            {" · "}
            <Link href="/signup" className="text-pine-deep">Create account</Link>
          </p>
        </div>
      </footer>
    </main>
  );
}
