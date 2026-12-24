import Link from "next/link";

const SWITCH_STEPS = [
  {
    title: "Export your employee roster",
    detail:
      "In your current payroll provider, export your employee list as a CSV file. Keep a copy of each employee's year-to-date pay and tax totals, and wait until your last payroll with that provider has been paid.",
  },
  {
    title: "Import your team and invite staff",
    detail:
      "Open Directory, choose Bulk Import CSV, and drop the file in. Common column names such as Employee Name, Work Email, Job Title, Hourly Rate, and Annual Salary are matched automatically, and you see a preview before anything is saved. Then invite each person to the Employee Portal.",
  },
  {
    title: "Enter year-to-date totals and run payroll",
    detail:
      "If you switch mid-year, open each employee's profile and enter their prior year-to-date gross pay, Social Security and FUTA wages, and federal withholding. Then run your first payroll in Blossom and download the NACHA .ach file for your bank or print checks.",
  },
];

export function SwitchInTenMinutes({
  id = "switch-in-10-minutes",
  showPageLink = true,
}: {
  id?: string;
  showPageLink?: boolean;
}) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="rounded-3xl border border-line bg-white p-5 sm:p-8">
        <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
          Switch in 10 minutes
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          Moving from your current payroll provider takes three steps. Plan the move between paydays so no one misses a check.
        </p>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          {SWITCH_STEPS.map((step, index) => (
            <li key={step.title} className="border-t-2 border-pine pt-4">
              <p className="text-sm font-semibold text-copper">Step {index + 1}</p>
              <h3 className="mt-1 font-display text-xl text-pine-deep">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{step.detail}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-6 text-pine-deep">
            Want help moving over? Gabriel or Timothy will walk you through it personally. Call{" "}
            <a href="tel:4329945563" className="whitespace-nowrap font-semibold underline">
              432-994-5563
            </a>
            .
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
            >
              Add Your Company
            </Link>
            {showPageLink ? (
              <Link
                href="/switch"
                className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-5 text-sm font-medium text-pine-deep"
              >
                See the switching guide
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
