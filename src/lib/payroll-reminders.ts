import { brandedEmailHtml, escapeHtml } from "./email-template";
import { asPayFrequency, payFrequencyLabel } from "./pay-schedule";
import { SITE_URL } from "./site";

export const REMINDER_DISCLAIMER =
  "Informational reminder only — verify your official IRS deposit schedule (monthly or semi-weekly) and bank cutoff times; not tax or legal advice.";

export type ReminderBannerData = {
  today: string;
  payday: string;
  daysUntilPayday: number;
  paydayUrgent: boolean;
  showPaydayReminder: boolean;
  eftpsDueDate: string;
  daysUntilEftps: number;
  eftpsUrgent: boolean;
  payFrequencyLabel: string;
  disclaimer: string;
};

export type ReminderCompanyInput = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  paySchedule: string;
  payday: string;
};

export type ReminderCandidate = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  kind: "pre_payday" | "eftps_deposit";
  targetDate: string;
  daysAway: number;
};

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function diffDays(fromIso: string, toIso: string): number {
  const ms = parseIsoDate(toIso).getTime() - parseIsoDate(fromIso).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * Computes the next monthly-depositor EFTPS reminder date (the 15th of the current month
 * if not yet passed, otherwise the 15th of the next month), rolling Sat/Sun forward to Monday.
 */
export function nextMonthlyEftpsDate(todayIso: string): string {
  const today = parseIsoDate(todayIso);
  let year = today.getUTCFullYear();
  let month = today.getUTCMonth(); // 0-indexed

  const adjustWeekend = (y: number, m: number, day: number): Date => {
    const dt = new Date(Date.UTC(y, m, day));
    const dow = dt.getUTCDay();
    if (dow === 6) dt.setUTCDate(dt.getUTCDate() + 2); // Saturday -> Monday
    if (dow === 0) dt.setUTCDate(dt.getUTCDate() + 1); // Sunday -> Monday
    return dt;
  };

  let due = adjustWeekend(year, month, 15);
  if (due.getTime() < today.getTime()) {
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
    due = adjustWeekend(year, month, 15);
  }
  return formatIsoDate(due);
}

export function computePayrollReminders(input: {
  today: string;
  payday: string;
  paySchedule: string;
}): ReminderBannerData {
  const daysUntilPayday = diffDays(input.today, input.payday);
  const eftpsDueDate = nextMonthlyEftpsDate(input.today);
  const daysUntilEftps = diffDays(input.today, eftpsDueDate);

  return {
    today: input.today,
    payday: input.payday,
    daysUntilPayday,
    paydayUrgent: daysUntilPayday >= 0 && daysUntilPayday <= 2,
    showPaydayReminder: daysUntilPayday >= 0 && daysUntilPayday <= 7,
    eftpsDueDate,
    daysUntilEftps,
    eftpsUrgent: daysUntilEftps >= 0 && daysUntilEftps <= 3,
    payFrequencyLabel: payFrequencyLabel(asPayFrequency(input.paySchedule)),
    disclaimer: REMINDER_DISCLAIMER,
  };
}

export function findUpcomingReminderCandidates(
  companies: ReminderCompanyInput[],
  todayIso: string,
): ReminderCandidate[] {
  const candidates: ReminderCandidate[] = [];
  const eftpsDate = nextMonthlyEftpsDate(todayIso);
  const daysUntilEftps = diffDays(todayIso, eftpsDate);

  for (const company of companies) {
    if (!company.ownerEmail.trim()) continue;
    const daysUntilPayday = diffDays(todayIso, company.payday);
    // Due from 2 days before payday through payday itself; the send log keeps it to one email per payday.
    if (daysUntilPayday >= 0 && daysUntilPayday <= 2) {
      candidates.push({
        companyId: company.companyId,
        companyName: company.companyName,
        ownerEmail: company.ownerEmail,
        kind: "pre_payday",
        targetDate: company.payday,
        daysAway: daysUntilPayday,
      });
    }
    if (daysUntilEftps >= 0 && daysUntilEftps <= 3) {
      candidates.push({
        companyId: company.companyId,
        companyName: company.companyName,
        ownerEmail: company.ownerEmail,
        kind: "eftps_deposit",
        targetDate: eftpsDate,
        daysAway: daysUntilEftps,
      });
    }
  }
  return candidates;
}

export function buildPrePaydayReminderEmail(input: {
  companyName: string;
  payday: string;
  payrollUrl?: string;
}): { subject: string; text: string; html: string } {
  const payrollUrl = input.payrollUrl ?? `${SITE_URL.replace(/\/+$/, "")}/payroll`;
  const subject = `Reminder: ${input.companyName} payday is coming up (${input.payday})`;
  const text = [
    `Hi ${input.companyName} team,`,
    "",
    `This is a quick reminder that your next scheduled payday is ${input.payday} (2 days away).`,
    "Review and approve pending timesheets, run payroll, and download your NACHA .ach file or printable checks ahead of your bank's cutoff.",
    "",
    "Open Payroll: " + payrollUrl,
    "",
    REMINDER_DISCLAIMER,
    "",
    "Blossom Payroll · 432-994-5563",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">Hi ${escapeHtml(input.companyName)} team,</p>`,
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">Your next scheduled payday is <strong>${escapeHtml(input.payday)}</strong> (2 days away). Review pending timesheets, run payroll, and export your NACHA .ach file or printable checks ahead of your bank cutoff.</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="background:#1a6fe0;border-radius:999px;"><a href="${escapeHtml(payrollUrl)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Open Payroll</a></td></tr></table>`,
    `<p style="margin:0;font-size:13px;line-height:1.6;color:#5b6d86;">${escapeHtml(REMINDER_DISCLAIMER)}</p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: "Upcoming payday", bodyHtml }),
  };
}

export function buildEftpsReminderEmail(input: {
  companyName: string;
  dueDate: string;
  payrollUrl?: string;
}): { subject: string; text: string; html: string } {
  const payrollUrl = input.payrollUrl ?? `${SITE_URL.replace(/\/+$/, "")}/payroll`;
  const subject = `EFTPS tax deposit reminder for ${input.companyName} (${input.dueDate})`;
  const text = [
    `Hi ${input.companyName} team,`,
    "",
    `Friendly reminder: the monthly federal payroll tax deposit window is coming up on ${input.dueDate}.`,
    "Open your Payroll page in Blossom Payroll to view your per-run EFTPS federal deposit summary before submitting your payment on EFTPS.gov.",
    "",
    "Open Payroll: " + payrollUrl,
    "",
    REMINDER_DISCLAIMER,
    "",
    "Blossom Payroll · 432-994-5563",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">Hi ${escapeHtml(input.companyName)} team,</p>`,
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">The monthly federal payroll tax deposit date is approaching on <strong>${escapeHtml(input.dueDate)}</strong>. Open your Payroll page to review your EFTPS deposit summary before submitting payment through EFTPS.gov.</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="background:#1a6fe0;border-radius:999px;"><a href="${escapeHtml(payrollUrl)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">View EFTPS Summary</a></td></tr></table>`,
    `<p style="margin:0;font-size:13px;line-height:1.6;color:#5b6d86;">${escapeHtml(REMINDER_DISCLAIMER)}</p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: "Upcoming EFTPS deposit window", bodyHtml }),
  };
}
