/**
 * "What's new" patch notes. Newest entries first.
 * To announce an update, add one entry at the top with a new unique id.
 * Only list features that are live.
 */
export type ChangelogEntry = {
  id: string;
  /** ISO date (YYYY-MM-DD) the change went live. */
  date: string;
  title: string;
  items: string[];
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: "2026-12-24-whats-new-benefits-policies",
    date: "2026-12-24",
    title: "What's new page, custom benefits, and policy uploads",
    items: [
      "This What's new page lists every update, and signed-in users see a small notice when something new is posted.",
      "Employers can add their own company benefits with costs, eligibility notes, and links. Employees see them on the Benefits page.",
      "Employers can upload policy documents (PDF, DOCX, PNG, JPG), add a description, edit the title or description, and delete them. Employees can view and download them from HR.",
    ],
  },
  {
    id: "2026-12-24-private-pages",
    date: "2026-12-24",
    title: "Private pages kept out of search results",
    items: [
      "Signed-in pages like payroll, billing, and the directory are now marked so search engines skip them. Public pages stay searchable.",
      "Owners no longer see errors on the Clock and My Pay pages.",
      "The Switch page has one main heading.",
    ],
  },
  {
    id: "2026-12-24-final-pass",
    date: "2026-12-24",
    title: "Plan selection carries into Billing, walkthrough requests on industry pages",
    items: [
      "The plan you pick at signup, or from the upgrade banner, is now carried into Billing and highlighted there.",
      "Every industry page has a \"Want a quick walkthrough or help switching?\" request form.",
      "The Schedule and Team Directory pages no longer scroll sideways on desktop.",
      "The \"Building Blossom Payroll\" counter on About updates across midnight without a reload.",
    ],
  },
  {
    id: "2026-12-24-feedback-button",
    date: "2026-12-24",
    title: "Blue draggable Feedback button",
    items: [
      "The Feedback button is blue, can be dragged anywhere on the screen with a mouse or finger, and stays inside the screen edges.",
      "On phones it starts a little higher so it doesn't cover the \"Try live demo\" button.",
    ],
  },
  {
    id: "2026-12-24-hire-termination-pos",
    date: "2026-12-24",
    title: "Offer letters, employee termination notices, and restaurant POS tools",
    items: [
      "Offer letters include an at-will statement and can be viewed and printed from Hiring, with who signed and when.",
      "Terminating an employee signs them out, removes future shifts, blocks clock and POS access, and sends them a termination notice email with the reason and how to get W-2 and pay stub copies.",
      "POS adds Counter, Dine-In, Takeout, and Drive-Thru order types, a Kitchen Display with order timers and Bump / Ready, a Staff PIN Clock, and barcode scanning on the Register.",
      "Managers get an End-of-Day Z-Report with cash and card split, tips, order types, and labor cost as a percent of sales. Card tips flow into payroll.",
    ],
  },
  {
    id: "2026-12-24-ach-consent",
    date: "2026-12-24",
    title: "Direct deposit authorization recorded",
    items: [
      "When an employee authorizes ACH direct deposit, the authorization is now saved on the server with the date, version, and IP address.",
    ],
  },
  {
    id: "2026-12-24-legal-accessibility",
    date: "2026-12-24",
    title: "Updated Terms and Privacy, new Accessibility page",
    items: [
      "Terms and Privacy were updated, and a new Accessibility statement page was added.",
      "Added W-9 certifications, the ACH authorization text, and a W-2 electronic delivery consent notice.",
      "Companies with 50 or more employees get a clear path to talk with us about onboarding.",
    ],
  },
  {
    id: "2026-12-24-calculator-switch",
    date: "2026-12-24",
    title: "Live paycheck preview and mid-year switch tools",
    items: [
      "The Payroll calculator shows a live 2026 Texas paycheck preview.",
      "The Switch page has tools for bringing over year-to-date totals when you switch mid-year.",
    ],
  },
  {
    id: "2026-12-24-additional-medicare",
    date: "2026-12-24",
    title: "Additional Medicare on pay stubs",
    items: ["Printable pay stubs and the W-2 summary now show the 0.9% Additional Medicare tax."],
  },
  {
    id: "2026-12-24-about-founding",
    date: "2026-12-24",
    title: "About page, founder story, and hidden-fee breakdown",
    items: [
      "New About page with the Midland founder story and a time-in-service counter.",
      "Founding Business program and a breakdown of fees.",
    ],
  },
  {
    id: "2026-12-23-schedules-contractors",
    date: "2026-12-23",
    title: "Semimonthly and monthly pay schedules, contractor W-9s, CPA bundle",
    items: [
      "Added semimonthly and monthly pay schedules.",
      "Contractors can fill out a W-9, and there's a CPA bundle export.",
      "Scheduled jobs for payroll reminders.",
    ],
  },
];

/** Returns entries sorted newest first (by date, then by listed order for the same date). */
export function sortedChangelog(entries: ChangelogEntry[] = CHANGELOG): ChangelogEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (a.entry.date === b.entry.date ? a.index - b.index : a.entry.date < b.entry.date ? 1 : -1))
    .map(({ entry }) => entry);
}

export function latestChangelogEntry(entries: ChangelogEntry[] = CHANGELOG): ChangelogEntry | null {
  return sortedChangelog(entries)[0] ?? null;
}

export function formatChangelogDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  if (!y || !m || !d) return date;
  return `${months[m - 1]} ${d}, ${y}`;
}
