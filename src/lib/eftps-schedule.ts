// Automated IRS EFTPS Deposit Schedule Generator (IRS Pub. 15 / Circular E).
import { roundMoney } from "./labor";

export type EftpsScheduleType = "monthly" | "semiweekly";

export const MONTHLY_LOOKBACK_LIMIT = 50_000;
export const NEXT_DAY_DEPOSIT_THRESHOLD = 100_000;

/** Observed US federal banking holidays (MM-DD fixed + key 2026 dates). */
const FIXED_HOLIDAYS_MMDD = new Set(["01-01", "06-19", "07-04", "11-11", "12-25"]);
const FLOATING_HOLIDAYS_ISO = new Set([
  "2026-01-19", // MLK Jr. Day
  "2026-02-16", // Presidents' Day
  "2026-05-25", // Memorial Day
  "2026-09-07", // Labor Day
  "2026-10-12", // Columbus Day
  "2026-11-26", // Thanksgiving
  "2027-01-18",
  "2027-02-15",
  "2027-05-31",
  "2027-09-06",
  "2027-10-11",
  "2027-11-25",
]);

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toIsoUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isBankingDay(date: Date): boolean {
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  const iso = toIsoUtc(date);
  if (FLOATING_HOLIDAYS_ISO.has(iso)) return false;
  if (FIXED_HOLIDAYS_MMDD.has(iso.slice(5))) return false;
  return true;
}

export function nextBankingDay(date: Date): Date {
  const d = new Date(date.getTime());
  while (!isBankingDay(d)) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d;
}

export function determineDepositSchedule(lookbackTaxLiability: number): EftpsScheduleType {
  return lookbackTaxLiability > MONTHLY_LOOKBACK_LIMIT ? "semiweekly" : "monthly";
}

export type EftpsDueDateResult = {
  payDate: string;
  depositAmount: number;
  schedule: EftpsScheduleType;
  nextDayRuleTriggered: boolean;
  dueDate: string;
  ruleExplanation: string;
};

export function calculateEftpsDueDate(input: {
  payDate: string;
  depositAmount: number;
  schedule: EftpsScheduleType;
}): EftpsDueDateResult {
  const pay = parseIsoUtc(input.payDate);
  const amount = roundMoney(Math.max(0, input.depositAmount));

  // $100,000 Next-Day Deposit Rule overrides both monthly and semi-weekly schedules.
  if (amount >= NEXT_DAY_DEPOSIT_THRESHOLD) {
    const next = new Date(pay.getTime());
    next.setUTCDate(next.getUTCDate() + 1);
    const due = nextBankingDay(next);
    return {
      payDate: input.payDate,
      depositAmount: amount,
      schedule: "semiweekly",
      nextDayRuleTriggered: true,
      dueDate: toIsoUtc(due),
      ruleExplanation:
        "IRS $100,000 Next-Day Deposit Rule triggered: deposit due by the next banking day (and depositor becomes semi-weekly for the remainder of the year and the following year).",
    };
  }

  if (input.schedule === "monthly") {
    const followingMonth15 = new Date(Date.UTC(pay.getUTCFullYear(), pay.getUTCMonth() + 1, 15));
    const due = nextBankingDay(followingMonth15);
    return {
      payDate: input.payDate,
      depositAmount: amount,
      schedule: "monthly",
      nextDayRuleTriggered: false,
      dueDate: toIsoUtc(due),
      ruleExplanation: "Monthly depositor: due by the 15th day of the following month (or next banking day).",
    };
  }

  // Semi-weekly rule:
  // Payday Wed (3), Thu (4), Fri (5) -> due following Wednesday (3).
  // Payday Sat (6), Sun (0), Mon (1), Tue (2) -> due following Friday (5).
  const dow = pay.getUTCDay();
  const targetDow = dow >= 3 && dow <= 5 ? 3 : 5;
  let delta = (targetDow - dow + 7) % 7;
  if (delta === 0) delta = 7;
  const target = new Date(pay.getTime());
  target.setUTCDate(target.getUTCDate() + delta);
  const due = nextBankingDay(target);

  return {
    payDate: input.payDate,
    depositAmount: amount,
    schedule: "semiweekly",
    nextDayRuleTriggered: false,
    dueDate: toIsoUtc(due),
    ruleExplanation:
      targetDow === 3
        ? "Semi-weekly depositor (Wed–Fri payday): due by the following Wednesday (or next banking day)."
        : "Semi-weekly depositor (Sat–Tue payday): due by the following Friday (or next banking day).",
  };
}

export function buildEftpsDepositCalendar(input: {
  lookbackTaxLiability: number;
  runs: Array<{ runId?: number; payDate: string; depositAmount: number }>;
}): {
  schedule: EftpsScheduleType;
  lookbackTaxLiability: number;
  entries: Array<EftpsDueDateResult & { runId?: number }>;
} {
  let activeSchedule = determineDepositSchedule(input.lookbackTaxLiability);
  const entries = input.runs.map((run) => {
    const res = calculateEftpsDueDate({
      payDate: run.payDate,
      depositAmount: run.depositAmount,
      schedule: activeSchedule,
    });
    if (res.nextDayRuleTriggered) activeSchedule = "semiweekly";
    return { runId: run.runId, ...res };
  });
  return {
    schedule: activeSchedule,
    lookbackTaxLiability: roundMoney(input.lookbackTaxLiability),
    entries,
  };
}
