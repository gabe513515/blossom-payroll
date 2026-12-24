/**
 * Mid-year switch helpers for /switch. Pure functions so they can run in the browser and in tests.
 */

export type QuarterInfo = {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  /** First day of the quarter, ISO date. */
  start: string;
  /** Last day of the quarter, ISO date. */
  end: string;
  label: string;
};

const QUARTER_ENDS = ["03-31", "06-30", "09-30", "12-31"];
const QUARTER_STARTS = ["01-01", "04-01", "07-01", "10-01"];

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function quarterOf(isoDate: string): QuarterInfo | null {
  if (!isIsoDate(isoDate)) return null;
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const quarter = (Math.floor((month - 1) / 3) + 1) as 1 | 2 | 3 | 4;
  return {
    year,
    quarter,
    start: year + "-" + QUARTER_STARTS[quarter - 1],
    end: year + "-" + QUARTER_ENDS[quarter - 1],
    label: "Q" + quarter + " " + year,
  };
}

export function formatLongDate(isoDate: string): string {
  if (!isIsoDate(isoDate)) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const MID_YEAR_HANDOFF_CHECKLIST: Array<{ title: string; detail: string }> = [
  {
    title: "Final pay date with your current provider",
    detail:
      "Write down the last payday your current provider will run. Every payday after that should come from Blossom Payroll, so no paycheck is paid twice or missed.",
  },
  {
    title: "Year-to-date gross and tax totals for each employee",
    detail:
      "Get each employee's gross wages, federal income tax, Social Security, and Medicare withheld so far this year, plus any pre-tax deductions. You enter these on each employee profile so pay stubs, wage caps, and W-2s stay correct.",
  },
  {
    title: "Quarterly filing boundary (Form 941 and Texas C-3)",
    detail:
      "Decide who files each quarter. The cleanest switch is on the first day of a quarter. If you switch mid-quarter, the wages from both systems in that quarter go on one Form 941 and one Texas C-3, so agree with your CPA on who files it.",
  },
  {
    title: "W-4 and direct deposit details checked",
    detail:
      "Confirm each employee's current W-4 filing status and bank account before your first Blossom payday, so withholding and pay land where they should.",
  },
];

export type HandoffRequestInput = {
  companyName: string;
  /** Target first payday on Blossom Payroll, ISO date. */
  firstPayday: string;
  /** Optional last payday with the current provider, ISO date. */
  lastPriorPayday?: string;
};

export type HandoffRequest = {
  subject: string;
  body: string;
  /** Plain note about the quarterly filing boundary for the chosen first payday. */
  quarterNote: string;
};

export function quarterBoundaryNote(firstPayday: string): string {
  const q = quarterOf(firstPayday);
  if (!q) return "";
  if (firstPayday === q.start) {
    return (
      "Your first payday falls on the first day of " +
      q.label +
      ", so the quarters split cleanly. Your current provider files every quarter before " +
      q.label +
      ", and " +
      q.label +
      " onward is filed from Blossom Payroll records."
    );
  }
  return (
    "Your first payday falls inside " +
    q.label +
    " (" +
    formatLongDate(q.start) +
    " to " +
    formatLongDate(q.end) +
    "). Wages paid by both systems during " +
    q.label +
    " belong on one Form 941 and one Texas C-3, so confirm with your CPA or current provider who files " +
    q.label +
    "."
  );
}

export function buildHandoffRequest(input: HandoffRequestInput): HandoffRequest {
  const company = input.companyName.trim() || "[Company name]";
  const first = isIsoDate(input.firstPayday) ? formatLongDate(input.firstPayday) : "[first payday]";
  const last = input.lastPriorPayday && isIsoDate(input.lastPriorPayday) ? formatLongDate(input.lastPriorPayday) : "";
  const year = isIsoDate(input.firstPayday) ? input.firstPayday.slice(0, 4) : String(new Date().getFullYear());

  const subject = "Year-to-date payroll totals for " + company + " before our payroll switch";

  const lines = [
    "Hello,",
    "",
    "We are moving payroll for " + company + " to Blossom Payroll. Our first payday on Blossom Payroll will be " + first + ".",
    last
      ? "Our last payday with you should be " + last + "."
      : "Could you confirm the last payday you will process for us?",
    "",
    "To carry our " + year + " totals over correctly, please send the following for each employee, as of that last payday:",
    "",
    "1. Gross wages paid year to date",
    "2. Federal income tax withheld year to date",
    "3. Social Security wages and Social Security tax withheld year to date",
    "4. Medicare wages and Medicare tax withheld year to date, including any Additional Medicare tax",
    "5. Texas unemployment (SUTA) taxable wages year to date",
    "6. Pre-tax deductions year to date, such as retirement or health insurance",
    "7. Current W-4 filing status and elections",
    "",
    "Please also confirm:",
    "",
    "- Which quarterly Form 941 filings for " + year + " you have already submitted",
    "- Which quarterly Texas Workforce Commission C-3 wage reports for " + year + " you have already submitted",
    "- Whether you will prepare year-end W-2s for the wages you paid, or whether we should prepare the full-year W-2s",
    "",
    "A payroll register or year-to-date report export works well if that is easier.",
    "",
    "Thank you,",
    company,
  ];

  return { subject, body: lines.join("\n"), quarterNote: quarterBoundaryNote(input.firstPayday) };
}
