import Link from "next/link";

const STEPS = [
  {
    num: "01",
    title: "Approve hours",
    body: "Review time-clock punches or enter regular, overtime, and tip hours for the pay period.",
  },
  {
    num: "02",
    title: "Check 2026 tax math",
    body: "Blossom calculates federal withholding, Social Security, Medicare, Additional Medicare over $200k, FUTA, Texas SUTA estimates, and net pay for every person.",
  },
  {
    num: "03",
    title: "Pay your team and set aside taxes",
    body: "Download the NACHA .ach file and upload it to your business bank, or print voucher checks. Use the EFTPS deposit summary and 941/940 worksheets to pay and file your payroll taxes.",
  },
];

export function HowPaydayWorks({ id = "how-payday-works" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
        How payday works
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        Three steps, and you stay in control of the money. Blossom does not debit your bank account.
      </p>
      <ol className="mt-5 grid divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white md:grid-cols-3 md:divide-x md:divide-y-0">
        {STEPS.map((step) => (
          <li key={step.title} className="p-6">
            <p className="font-mono text-xs font-semibold text-copper">{step.num}</p>
            <p className="mt-1 font-display text-xl text-pine-deep">{step.title}</p>
            <p className="mt-2 text-sm leading-6 text-muted">{step.body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted">
        Automated direct deposit and tax filing are planned for later. Until then, the steps above are how every payday works.{" "}
        <Link href="/trust" className="text-pine underline">
          See what is live today
        </Link>
        .
      </p>
    </section>
  );
}

export function TrustStrip({ className = "" }: { className?: string }) {
  const items = ["No contracts", "Cancel anytime", "1-click data export", "Flat price, no per-employee fees"];
  return (
    <ul
      className={"flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-line py-2.5 text-xs font-medium text-pine-deep " + className}
      aria-label="Plan terms"
    >
      {items.map((item, idx) => (
        <li key={item} className="inline-flex items-center gap-4">
          {idx > 0 ? <span aria-hidden="true" className="text-muted">·</span> : null}
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
