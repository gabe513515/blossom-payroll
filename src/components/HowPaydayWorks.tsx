import Link from "next/link";

const STEPS = [
  {
    title: "1. Approve hours",
    body: "Employees clock in on the time clock or submit timesheets. You approve the hours, and overtime is calculated by the week.",
  },
  {
    title: "2. Run payroll",
    body: "Blossom calculates gross pay, federal and state withholding, Social Security, Medicare, and deductions, then publishes each pay stub to the Employee Portal.",
  },
  {
    title: "3. Pay your team and set aside taxes",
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
      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {STEPS.map((step) => (
          <li key={step.title} className="rounded-3xl border border-line bg-white p-5">
            <p className="font-display text-xl text-pine-deep">{step.title}</p>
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
    <ul className={"flex flex-wrap gap-2 " + className} aria-label="Plan terms">
      {items.map((item) => (
        <li key={item} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-pine-deep">
          {item}
        </li>
      ))}
    </ul>
  );
}
