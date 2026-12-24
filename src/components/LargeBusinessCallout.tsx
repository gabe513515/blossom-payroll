/**
 * Honest large-business / multi-location inquiry callout.
 * Links to the walkthrough lead form (posted to /api/leads) and the founders' phone line.
 */
export function LargeBusinessCallout({
  id = "large-business",
  walkthroughHref = "#walkthrough",
}: {
  id?: string;
  walkthroughHref?: string;
}) {
  return (
    <aside
      id={id}
      aria-labelledby={id + "-title"}
      className="min-w-0 rounded-2xl border border-line bg-white p-5"
    >
      <h3 id={id + "-title"} className="font-display text-xl text-pine-deep">
        50+ employees or multiple locations?
      </h3>
      <p className="mt-2 text-sm leading-6 text-muted">
        Here is what works today for larger Texas teams and businesses with more than one location:
      </p>
      <ul className="mt-2 grid list-disc gap-1 pl-5 text-sm leading-6 text-muted">
        <li>Flat $199/mo on Scale with unlimited W-2 and 1099 headcount and $0 per-employee fees.</li>
        <li>Role-separated access for admins, payroll specialists, and managers.</li>
        <li>Bank-ready NACHA .ach files and CPA ZIP export bundles for your bookkeeper or accountant.</li>
        <li>A custom onboarding walkthrough with the founders, Gabriel and Timothy.</li>
      </ul>
      <p className="mt-2 text-sm leading-6 text-muted">
        To be upfront: automated 50-state or global payroll tax e-filing is not live today. Automated US direct deposit
        and tax filing through our embedded payroll partner, Check, is planned but not active yet, so your business or CPA
        still submits ACH files and files payroll taxes.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <a
          href={walkthroughHref}
          className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white hover:bg-pine-deep"
        >
          Request a walkthrough
        </a>
        <a
          href="tel:4329945563"
          className="inline-flex min-h-12 items-center whitespace-nowrap rounded-full border border-line bg-paper px-5 text-sm font-medium text-pine-deep"
        >
          Call 432-994-5563
        </a>
      </div>
    </aside>
  );
}
