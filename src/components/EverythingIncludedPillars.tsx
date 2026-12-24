const PILLARS = [
  {
    title: "Payroll & Payouts",
    items: [
      "Gross pay, overtime, and net pay for every run",
      "Printable pay stubs and year-to-date totals",
      "NACHA .ach direct-deposit file for your own bank",
      "Printable 8.5 x 11 inch voucher payroll checks",
    ],
  },
  {
    title: "2026 Tax & Compliance",
    items: [
      "2026 IRS federal withholding, Social Security, Medicare, and FUTA",
      "Per-run EFTPS Form 941 and FUTA deposit summary",
      "Form 941 and 940 summary worksheets",
      "W-2 readiness totals and 1099-NEC contractor summaries",
    ],
  },
  {
    title: "Team, Time Clock & HR",
    items: [
      "Time clock with meals, breaks, and worksite location checks",
      "Weekly scheduling with shift swaps and drops",
      "Offer letters, onboarding, I-9 checklists, and handbooks",
      "Operations Templates Library at no extra cost",
    ],
  },
  {
    title: "Blossom POS Add-On",
    items: [
      "$100/month or $1,000/year flat add-on",
      "Stripe Terminal contactless card readers (Stripe setup required)",
      "80mm and 58mm thermal receipts, cash drawer, USB barcode scanner",
      "Profit and loss, daily restock, and Bin Charts food waste control",
    ],
  },
];

export function EverythingIncludedPillars() {
  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PILLARS.map((pillar) => (
        <article key={pillar.title} className="rounded-3xl border border-line bg-white p-5">
          <h3 className="font-display text-xl text-pine-deep">{pillar.title}</h3>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            {pillar.items.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden="true" className="mt-0.5 text-copper">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
