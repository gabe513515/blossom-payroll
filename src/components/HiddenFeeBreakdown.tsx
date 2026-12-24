const ROWS: { topic: string; blossom: string; typical: string }[] = [
  {
    topic: "Monthly base and per-employee fee",
    blossom: "$49, $99, or $199 a month flat. $0 per person.",
    typical: "Base fee plus about $6 to $12 per employee, every month.",
  },
  {
    topic: "Setup and onboarding help",
    blossom: "$0. Free hands-on setup from the founders at 432-994-5563.",
    typical: "Often costs extra or is self-serve.",
  },
  {
    topic: "Time clock and shift scheduling",
    blossom: "Included at $0 extra.",
    typical: "Paid add-on or a separate app.",
  },
  {
    topic: "Off-cycle and bonus payroll runs",
    blossom: "$0 extra. No per-run fees.",
    typical: "Often charged for each extra run.",
  },
  {
    topic: "Year-end W-2 and 1099-NEC exports and summaries",
    blossom: "Included.",
    typical: "Often charged per form.",
  },
  {
    topic: "Contracts and cancellation",
    blossom: "Month-to-month. Cancel and export your data anytime.",
    typical: "Annual lock-ins or hurdles when you try to leave.",
  },
  {
    topic: "Support on Friday morning",
    blossom: "Direct Midland, TX line at 432-994-5563, answered by Gabriel or Timothy.",
    typical: "Ticket queues and call centers.",
  },
];

export function HiddenFeeBreakdown({ id = "hidden-fee-breakdown" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
        Flat-Rate vs. Typical Per-Employee Payroll: Hidden-Fee Breakdown
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        The monthly price is only part of the bill. Here is where extra charges tend to show up, and what Blossom Payroll includes instead.
      </p>
      <p className="mt-3 text-xs text-muted sm:hidden">Swipe the table sideways to see every column.</p>
      <div className="mt-2 max-w-full overflow-x-auto rounded-3xl border border-line bg-white sm:mt-4">
        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="px-4 py-3">What you pay for</th>
              <th scope="col" className="px-4 py-3 text-pine-deep">Blossom Payroll</th>
              <th scope="col" className="px-4 py-3">Typical Per-Employee Providers</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.topic} className="border-b border-line align-top last:border-b-0">
                <th scope="row" className="px-4 py-3 text-left font-medium text-pine-deep">{row.topic}</th>
                <td className="bg-paper/60 px-4 py-3 font-medium text-pine-deep">{row.blossom}</td>
                <td className="px-4 py-3 text-muted">{row.typical}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">
        Typical provider practices vary by plan; not a quote for any specific company.
      </p>
    </section>
  );
}
