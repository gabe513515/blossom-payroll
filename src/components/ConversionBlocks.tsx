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
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">How switching works</h2>
      <ol className="mt-6 grid gap-6 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="border-l-2 border-pine/30 pl-4">
            <p className="font-mono text-xs font-semibold text-copper" aria-hidden="true">
              0{index + 1}
            </p>
            <h3 className="mt-1 font-display text-xl text-pine-deep">
              <span className="sr-only">Step {index + 1}: </span>
              {step.title}
            </h3>
            <p className="mt-2 text-sm leading-6 text-muted">{step.detail}</p>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm leading-6 text-pine-deep">
        Your flat monthly plan covers your payroll runs with no per-run fees and no setup fees.
      </p>
    </section>
  );
}

export function IndustryGrid({ id = "built-for-your-business" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">Built for your kind of business</h2>
      <div className="mt-5 grid overflow-hidden rounded-2xl border border-line bg-white sm:grid-cols-2">
        {INDUSTRIES.map((industry, idx) => (
          <article
            key={industry.title}
            className={
              "p-6 " +
              (idx >= 2 ? "border-t border-line " : "") +
              (idx % 2 === 1 ? "sm:border-l sm:border-line " : "") +
              (idx === 1 ? "border-t border-line sm:border-t-0" : "")
            }
          >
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
            <h2 id="setup-help-title" className="font-display text-2xl leading-tight sm:text-3xl">
              Switching from another provider, or running payroll for the first time?
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/85 sm:text-base">
              Free hands-on setup help from Gabriel or Timothy in Midland, Texas. We will help you move your employee list, set your pay schedule, and run your first payroll. Call{" "}
              <a href="tel:4329945563" className="whitespace-nowrap font-semibold text-white underline">
                432-994-5563
              </a>{" "}
              as a new company to get your first month free.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href="tel:4329945563"
              className="inline-flex min-h-12 items-center rounded-full bg-white px-6 text-sm font-semibold text-pine-deep"
            >
              Call 432-994-5563
            </a>
            <Link
              href="/signup"
              className="inline-flex min-h-12 items-center rounded-full border border-white/40 px-5 text-sm font-medium text-white"
            >
              Add your company
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
