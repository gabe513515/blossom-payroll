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

export type RecoveryCandidate = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  kind: "failed_payment" | "abandoned_signup" | "win_back";
  step: string;
};

export type RecoveryCompanyRow = {
  companyId: number;
  companyName: string;
  ownerEmail: string;
  subscriptionStatus: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  currentPeriodEnd: string | null;
  billingExempt: boolean;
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

function hoursBetween(earlierIso: string | null, nowMs: number): number | null {
  if (!earlierIso) return null;
  const ts = Date.parse(earlierIso);
  if (!Number.isFinite(ts)) return null;
  return (nowMs - ts) / (1000 * 60 * 60);
}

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

    if (status === "past_due" || status === "unpaid") {
      const refHours = hoursBetween(row.updatedAt ?? row.currentPeriodEnd ?? row.createdAt, nowMs);
      if (refHours == null) continue;
      const days = refHours / 24;
      if (days >= 6.5 && days < 8) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "failed_payment", step: "7" });
      } else if (days >= 2.5 && days < 4) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "failed_payment", step: "3" });
      } else if (days >= 0.5 && days < 2) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "failed_payment", step: "1" });
      }
    } else if (status === "pending_payment") {
      const ageHours = hoursBetween(row.createdAt, nowMs);
      if (ageHours == null) continue;
      if (ageHours >= 24 && ageHours < 36) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "abandoned_signup", step: "24h" });
      } else if (ageHours >= 2 && ageHours < 6) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "abandoned_signup", step: "2h" });
      }
    } else if (status === "canceled") {
      const ageHours = hoursBetween(row.updatedAt ?? row.currentPeriodEnd ?? row.createdAt, nowMs);
      if (ageHours == null) continue;
      const days = ageHours / 24;
      if (days >= 13.5 && days < 15.5) {
        candidates.push({ companyId: row.companyId, companyName: row.companyName, ownerEmail: row.ownerEmail, kind: "win_back", step: "14d" });
      }
    }
  }

  return candidates;
}
