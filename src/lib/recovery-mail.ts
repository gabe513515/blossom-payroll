import { brandedEmailHtml, escapeHtml } from "./email-template";
import { SITE_URL } from "./site";

export const RECOVERY_PHONE = "432-994-5563";

export type RecoveryEmailContent = {
  subject: string;
  text: string;
  html: string;
};

export type FailedPaymentStep = 1 | 3 | 7;
export type AbandonedSignupStep = "2h" | "24h";

export type RecoveryCompanyRow = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  subscriptionStatus: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  currentPeriodEnd: string | null;
  billingExempt: boolean;
  pastDueAt?: string | null;
  canceledAt?: string | null;
};

function billingLink(baseUrl = SITE_URL): string {
  return `${baseUrl.replace(/\/+$/, "")}/billing`;
}

export function buildMultiStepFailedPaymentEmail(input: {
  companyName?: string;
  step: FailedPaymentStep;
  billingUrl?: string;
}): RecoveryEmailContent {
  const company = input.companyName?.trim() || "your company";
  const url = input.billingUrl?.trim() || billingLink();

  const copyByStep: Record<FailedPaymentStep, { subject: string; headline: string; urgency: string }> = {
    1: {
      subject: `Payment retry notice: update your card for ${company} on Blossom Payroll`,
      headline: `Day 1 reminder: your latest Blossom Payroll subscription payment for ${company} did not go through.`,
      urgency: "Update your payment method now to keep payroll, time tracking, and the Employee Portal running smoothly.",
    },
    3: {
      subject: `Reminder (Day 3): update your payment method for ${company}`,
      headline: `Your Blossom Payroll subscription payment for ${company} is still past due.`,
      urgency: "Please update your billing card in the next few days so your team does not lose access to schedules, timesheets, or pay stubs.",
    },
    7: {
      subject: `Final notice before workspace pause: ${company} on Blossom Payroll`,
      headline: `Your Blossom Payroll account for ${company} is scheduled to pause unless your payment method is updated.`,
      urgency: "Update your card today to prevent any interruption to upcoming pay runs and Employee Portal access.",
    },
  };

  const copy = copyByStep[input.step];
  const help = `Need help over the phone? Call us directly at ${RECOVERY_PHONE} or reply to this email.`;
  const text = [
    `Hi ${company} team,`,
    "",
    copy.headline,
    "",
    copy.urgency,
    "",
    `Update payment method: ${url}`,
    "",
    help,
    "",
    "— Blossom Payroll",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(company)} team,</p>`,
    `<p style="margin:0 0 12px;">${escapeHtml(copy.headline)}</p>`,
    `<p style="margin:0 0 18px;">${escapeHtml(copy.urgency)}</p>`,
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1f3d33;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;">Update payment method</a></p>`,
    `<p style="margin:0;color:#4a5d54;font-size:14px;">${escapeHtml(help)}</p>`,
  ].join("");

  return {
    subject: copy.subject,
    text,
    html: brandedEmailHtml({ title: copy.subject, bodyHtml }),
  };
}

export function buildAbandonedSignupEmail(input: {
  companyName?: string;
  step: AbandonedSignupStep;
  billingUrl?: string;
}): RecoveryEmailContent {
  const company = input.companyName?.trim() || "your team";
  const url = input.billingUrl?.trim() || billingLink();
  const isFirst = input.step === "2h";
  const subject = isFirst
    ? `Finish setting up ${company} on Blossom Payroll`
    : `Still ready when you are: complete your Blossom Payroll setup for ${company}`;
  const lead = isFirst
    ? `You started setting up ${company} on Blossom Payroll, and your workspace is ready as soon as you finish checkout.`
    : `Just checking in — your Blossom Payroll workspace for ${company} is saved and waiting for you to activate your flat-rate plan.`;
  const pitch =
    "Flat monthly pricing starts at $49/month with no per-employee fees, including time clock, schedules, NACHA bank export, printable checks, and the Employee Portal.";
  const help = `Have a question before activating? Call us directly at ${RECOVERY_PHONE} and we will walk through it with you.`;

  const text = [
    `Hi ${company} team,`,
    "",
    lead,
    "",
    pitch,
    "",
    `Finish setup: ${url}`,
    "",
    help,
    "",
    "— Blossom Payroll",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(company)} team,</p>`,
    `<p style="margin:0 0 12px;">${escapeHtml(lead)}</p>`,
    `<p style="margin:0 0 18px;">${escapeHtml(pitch)}</p>`,
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1f3d33;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;">Complete checkout</a></p>`,
    `<p style="margin:0;color:#4a5d54;font-size:14px;">${escapeHtml(help)}</p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: subject, bodyHtml }),
  };
}

export function buildWinBackEmail(input: {
  companyName?: string;
  billingUrl?: string;
}): RecoveryEmailContent {
  const company = input.companyName?.trim() || "your team";
  const url = input.billingUrl?.trim() || billingLink();
  const subject = `We kept your ${company} workspace ready on Blossom Payroll`;
  const lead = `It has been two weeks since ${company} canceled on Blossom Payroll. Your employee roster, pay history, and settings are still safely archived if you ever want to reactivate.`;
  const pitch =
    "You can restart any time with flat monthly pricing (or save 2 months with annual billing) and zero per-employee charges.";
  const help = `Want to talk through what would make Blossom Payroll a better fit? Call us at ${RECOVERY_PHONE} or reply directly to this email.`;

  const text = [
    `Hi ${company} team,`,
    "",
    lead,
    "",
    pitch,
    "",
    `Reactivate workspace: ${url}`,
    "",
    help,
    "",
    "— Blossom Payroll",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(company)} team,</p>`,
    `<p style="margin:0 0 12px;">${escapeHtml(lead)}</p>`,
    `<p style="margin:0 0 18px;">${escapeHtml(pitch)}</p>`,
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1f3d33;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;">Reactivate Blossom Payroll</a></p>`,
    `<p style="margin:0;color:#4a5d54;font-size:14px;">${escapeHtml(help)}</p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: subject, bodyHtml }),
  };
}

function hoursBetween(earlierIso: string | null | undefined, nowMs: number): number | null {
  if (!earlierIso) return null;
  const ts = Date.parse(earlierIso);
  if (!Number.isFinite(ts)) return null;
  return (nowMs - ts) / (1000 * 60 * 60);
}

function episodeKey(iso: string | null | undefined): string {
  if (!iso) return "unknown";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return String(iso).slice(0, 19);
  return new Date(ts).toISOString().slice(0, 16);
}

export type RecoveryCandidate = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  kind: "failed_payment" | "abandoned_signup" | "win_back";
  step: string;
  /** Unique per company + kind: identifies this step of this past-due/cancel/signup episode. */
  stepKey: string;
  /** Earlier steps of the same episode to mark as handled so they never go out late. */
  supersededStepKeys: string[];
};

/**
 * Picks the recovery emails that are due now.
 *
 * Timing is measured from the real past-due date (pastDueAt) or cancel date (canceledAt)
 * recorded by the Stripe webhook, never from the subscription period end. Windows are open
 * ended (Day 1 = 24h or more, Day 3 = 72h or more, Day 7 = 168h or more) and the caller
 * skips anything already in notification_send_log, so each step goes out exactly once even
 * when a scheduled run is late. When a run is late enough that a later step is due, only
 * the latest due step is sent and the earlier ones are marked as handled.
 */
export function findRecoveryCandidates(
  rows: RecoveryCompanyRow[],
  now: Date = new Date(),
): RecoveryCandidate[] {
  const nowMs = now.getTime();
  const candidates: RecoveryCandidate[] = [];

  for (const row of rows) {
    if (row.billingExempt) continue;
    if (!row.ownerEmail || !row.ownerEmail.includes("@")) continue;
    const status = (row.subscriptionStatus ?? "").toLowerCase();
    const base = { companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail };

    if (status === "past_due" || status === "unpaid") {
      const since = row.pastDueAt ?? row.updatedAt ?? row.createdAt;
      const hours = hoursBetween(since, nowMs);
      if (hours == null) continue;
      const episode = episodeKey(since);
      const key = (step: number) => episode + ":day" + step;
      if (hours >= 168) {
        candidates.push({ ...base, kind: "failed_payment", step: "7", stepKey: key(7), supersededStepKeys: [key(1), key(3)] });
      } else if (hours >= 72) {
        candidates.push({ ...base, kind: "failed_payment", step: "3", stepKey: key(3), supersededStepKeys: [key(1)] });
      } else if (hours >= 24) {
        candidates.push({ ...base, kind: "failed_payment", step: "1", stepKey: key(1), supersededStepKeys: [] });
      }
    } else if (status === "pending_payment") {
      const hours = hoursBetween(row.createdAt, nowMs);
      if (hours == null) continue;
      const episode = episodeKey(row.createdAt);
      if (hours >= 24) {
        candidates.push({
          ...base,
          kind: "abandoned_signup",
          step: "24h",
          stepKey: episode + ":24h",
          supersededStepKeys: [episode + ":2h"],
        });
      } else if (hours >= 2) {
        candidates.push({ ...base, kind: "abandoned_signup", step: "2h", stepKey: episode + ":2h", supersededStepKeys: [] });
      }
    } else if (status === "canceled") {
      const since = row.canceledAt ?? row.updatedAt ?? row.createdAt;
      const hours = hoursBetween(since, nowMs);
      if (hours == null) continue;
      const days = hours / 24;
      // Send once from day 14. Stop after day 60 so long-canceled accounts are not emailed out of the blue.
      if (days >= 14 && days <= 60) {
        candidates.push({
          ...base,
          kind: "win_back",
          step: "14d",
          stepKey: episodeKey(since) + ":14d",
          supersededStepKeys: [],
        });
      }
    }
  }

  return candidates;
}
