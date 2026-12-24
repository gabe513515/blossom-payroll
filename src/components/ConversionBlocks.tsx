import Link from "next/link";

const STEPS = [
  {
    title: "Create your company",
    detail: "Sign up online, pick Starter, Growth, or Scale, and set your pay schedule. No sales call and no setup fee.",
  },
  {
    title: "Add your team & hours",
    detail: "Add employees and contractors with their pay rates and W-4 details, then track hours with the time clock or enter them yourself.",
  },
  {
    title: "Run payroll in minutes",
    detail: "Review gross pay, 2026 withholding, and net pay, then export the NACHA .ach direct-deposit file for your bank or print 8.5 x 11 inch voucher checks, with your EFTPS tax deposit summary for the run.",
  },
];

const INDUSTRIES = [
  {
    title: "Restaurants & Cafes",
    detail: "Blossom POS with optional Bin Charts & Food Waste Control, plus the time clock with meals and breaks.",
  },
  {
    title: "Retail & Shops",
    detail: "Stripe Terminal card readers for contactless payments, USB barcode scanner support, and 80mm or 58mm thermal receipts.",
  },
  {
    title: "Salons, Barbershops & Services",
    detail: "Weekly scheduling with shift swaps and drops, breaks, and pay stubs for hourly or salaried staff.",
  },
  {
    title: "Contractors & Trades",
    detail: "Worksite location checks on clock-ins once you add your worksite, plus W-2 readiness totals and 1099-NEC contractor summaries.",
  },
];

export function SwitchingSteps({ id = "how-switching-works" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Simple from day one</p>
      <h2 id={id + "-title"} className="mt-1 font-display text-3xl text-pine-deep">How switching works</h2>
      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="rounded-3xl border border-line bg-white p-5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-pine font-display text-lg text-white" aria-hidden="true">
              {index + 1}
            </span>
            <h3 className="mt-3 font-display text-xl text-pine-deep">
              <span className="sr-only">Step {index + 1}: </span>
              {step.title}
            </h3>
            <p className="mt-2 text-sm leading-6 text-muted">{step.detail}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm leading-6 text-pine-deep">
        Your flat monthly plan covers your payroll runs with no per-run fees and no setup fees.
      </p>
    </section>
  );
}

export function IndustryGrid({ id = "built-for-your-business" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Made for small teams</p>
      <h2 id={id + "-title"} className="mt-1 font-display text-3xl text-pine-deep">Built for your kind of business</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {INDUSTRIES.map((industry) => (
          <article key={industry.title} className="rounded-3xl border border-line bg-white p-5">
            <h3 className="font-display text-xl text-pine-deep">{industry.title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted">{industry.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function SetupHelpBanner() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby="setup-help-title">
      <div className="rounded-[2rem] bg-pine-deep p-6 text-white sm:p-8">
        <div className="grid gap-5 md:grid-cols-[1.4fr_auto] md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ffd0e0]">Free hands-on setup help</p>
            <h2 id="setup-help-title" className="mt-2 font-display text-2xl leading-tight sm:text-3xl">
              Switching from another provider, or running payroll for the first time?
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85 sm:text-base">
              Call Gabriel or Timothy directly for personal setup help. New companies that call us directly get their first month free.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="tel:4329945563" className="inline-flex min-h-12 items-center whitespace-nowrap rounded-full bg-white px-6 text-sm font-semibold text-pine-deep">
              Call 432-994-5563
            </a>
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-6 text-sm font-medium text-white">
              Start now
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
