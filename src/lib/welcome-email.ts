import { persistableInterval, priceForInterval, type BillingInterval } from "./billing-interval";
import { sql } from "./db";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { sendMail, type MailResult } from "./mail";
import { planByTier, type Plan } from "./plans";
import { WELCOME_EMAIL_NOTICE } from "./legal-disclosures";
import { SITE_URL } from "./site";

export const SUPPORT_PHONE = "432-994-5563";

export type WelcomeEmailInput = {
  companyName: string;
  plan: Plan;
  interval: BillingInterval;
  includesPos: boolean;
};

export type WelcomeEmailContent = {
  subject: string;
  text: string;
  html: string;
};

function planBenefits(plan: Plan): string[] {
  if (plan.tier === "starter") {
    return [
      "Payroll for up to 15 employees",
      "Simple, flat pricing with no surprise per-employee fees",
      "Fast setup and straightforward pay runs from your dashboard",
      "Direct support from our team whenever you need help (" + SUPPORT_PHONE + ")",
    ];
  }
  if (plan.tier === "growth") {
    return [
      "Payroll for up to 50 employees",
      "Room for your team to grow without jumping to expensive enterprise pricing",
      "Streamlined pay runs and employee management in one place",
      "Direct support from our team (" + SUPPORT_PHONE + ")",
    ];
  }
  return [
    "Payroll for unlimited employees at one flat rate",
    "Built for larger and fast-growing teams who want predictable payroll costs",
    "Full dashboard access with no per-head price hikes as you hire",
    "Direct support from our team (" + SUPPORT_PHONE + ")",
  ];
}

export function welcomeEmailBenefits(input: Pick<WelcomeEmailInput, "plan" | "includesPos">): string[] {
  const benefits = planBenefits(input.plan);
  if (input.includesPos) {
    benefits.push("Integrated POS add-on included alongside your payroll account");
  }
  return benefits;
}

export function welcomeEmailSubject(planName: string): string {
  return "Welcome to Blossom Payroll - your " + planName + " plan is ready";
}

export function buildWelcomeEmail(input: WelcomeEmailInput): WelcomeEmailContent {
  const benefits = welcomeEmailBenefits(input);
  const money = (value: number) => "$" + value.toLocaleString("en-US");
  const price =
    input.interval === "year"
      ? money(input.plan.annualPrice) + " a year"
      : input.interval === "semimonthly"
        ? "$" + priceForInterval(input.plan.monthlyPrice, "semimonthly").toFixed(2) + " every 2 weeks"
        : money(input.plan.monthlyPrice) + " a month";
  const billingUrl = SITE_URL.replace(/\/+$/, "") + "/billing";
  const company = input.companyName.trim();
  const greeting = company ? "Hi " + company + " team," : "Hi there,";
  const intro =
    "Thank you for choosing Blossom Payroll. Your " + input.plan.name + " plan (" + price + ") is ready, and your company workspace is open.";
  const benefitsLead = "Here is what comes with your " + input.plan.name + " plan:";
  const annualPitch =
    input.interval === "month"
      ? "Want to save 2 months? Switch to annual billing anytime on your Billing page (Starter $490/yr, Growth $990/yr, Scale $1,990/yr)."
      : "You are locked into annual billing with 2 months free compared to paying monthly.";
  const upgrade =
    "You can upgrade your plan at absolutely any time right from your Billing page, with no hassle and no need to start over.";
  const compliance = WELCOME_EMAIL_NOTICE;
  const closing =
    "Thanks for trusting us with your business. If you ever need anything, just reply to this email or call us directly at " +
    SUPPORT_PHONE +
    ".";

  const text = [
    greeting,
    "",
    intro,
    "",
    benefitsLead,
    ...benefits.map((benefit) => "- " + benefit),
    "",
    annualPitch,
    upgrade,
    "Billing page: " + billingUrl,
    "",
    compliance,
    "",
    closing,
    "",
    "Gabriel Espinoza",
    "Blossom Payroll",
    SUPPORT_PHONE,
  ].join("\n");

  const p = 'style="margin:0 0 16px;font-size:16px;line-height:1.7;"';
  const bodyHtml = [
    "<p " + p + ">" + escapeHtml(greeting) + "</p>",
    "<p " + p + ">" + escapeHtml(intro) + "</p>",
    '<p style="margin:0 0 8px;font-size:16px;line-height:1.7;"><strong>' + escapeHtml(benefitsLead) + "</strong></p>",
    '<ul style="margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.7;">' +
      benefits.map((benefit) => '<li style="margin:0 0 6px;">' + escapeHtml(benefit) + "</li>").join("") +
      "</ul>",
    "<p " + p + ">" + escapeHtml(upgrade) + ' <a href="' + escapeHtml(billingUrl) + '" style="color:#0d3f8f;">Open your Billing page</a>.</p>',
    "<p " + p + ">" + escapeHtml(compliance) + "</p>",
    "<p " + p + ">" + escapeHtml(closing) + "</p>",
    '<p style="margin:0;font-size:16px;line-height:1.7;">Gabriel Espinoza<br />Blossom Payroll<br />' + SUPPORT_PHONE + "</p>",
  ].join("");

  const subject = welcomeEmailSubject(input.plan.name);
  return {
    subject,
    text,
    html: brandedEmailHtml({ title: subject, bodyHtml }),
  };
}

export type WelcomeEmailOutcome =
  | { status: "sent" | "preview"; to: string[] }
  | { status: "already_sent" | "not_active" | "no_recipient" | "failed" | "error"; detail?: string };

type CompanyRow = {
  id: number;
  name: string;
  plan_tier: string | null;
  subscription_status: string | null;
  billing_exempt: boolean | number | null;
  billing_interval: string | null;
  pos_addon_active: boolean | number | null;
  welcome_email_sent_at: string | Date | null;
};

function truthy(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

async function companyRecipients(companyId: number): Promise<string[]> {
  const rows = await sql<{ email: string }>(
    "select distinct lower(email) as email from company_admins where company_id = $1 and email <> ''",
    [companyId],
  );
  return rows.map((row) => row.email.trim()).filter((email) => email.includes("@"));
}

/**
 * Sends the plan welcome email once per company, right after the company gets payroll access
 * (paid Stripe Checkout or a complimentary promo unlock). The welcome_email_sent_at claim makes
 * webhook retries and the confirm route safe: only the first caller sends.
 * Never throws, so a mail problem can't break checkout fulfillment.
 */
export async function sendWelcomeEmailOnce(
  companyId: number | null | undefined,
  deps: {
    send?: (message: { to: string; subject: string; text: string; html?: string }) => Promise<MailResult>;
  } = {},
): Promise<WelcomeEmailOutcome> {
  if (!companyId || !Number.isInteger(companyId) || companyId <= 0) return { status: "not_active" };
  const send = deps.send ?? sendMail;
  let claimed = false;
  try {
    const rows = await sql<CompanyRow>(
      "select id, name, plan_tier, subscription_status, billing_exempt, billing_interval, pos_addon_active, welcome_email_sent_at from companies where id = $1",
      [companyId],
    );
    const company = rows[0];
    if (!company) return { status: "not_active" };
    if (company.welcome_email_sent_at) return { status: "already_sent" };
    const exempt = truthy(company.billing_exempt);
    const active = exempt || company.subscription_status === "active" || company.subscription_status === "trialing";
    if (!active) return { status: "not_active" };

    const recipients = await companyRecipients(companyId);
    if (recipients.length === 0) return { status: "no_recipient" };

    const claim = await sql<{ id: number }>(
      "update companies set welcome_email_sent_at = now() where id = $1 and welcome_email_sent_at is null returning id",
      [companyId],
    );
    if (!claim[0]) return { status: "already_sent" };
    claimed = true;

    const plan = (company.plan_tier && planByTier(company.plan_tier)) || planByTier("scale")!;
    const content = buildWelcomeEmail({
      companyName: company.name ?? "",
      plan,
      interval: persistableInterval(company.billing_interval),
      includesPos: exempt || truthy(company.pos_addon_active),
    });

    const sent: string[] = [];
    let preview = false;
    for (const to of recipients) {
      const result = await send({ to, subject: content.subject, text: content.text, html: content.html });
      if (result.status === "failed") continue;
      if (result.status === "preview") preview = true;
      sent.push(to);
    }
    if (sent.length === 0) {
      await sql("update companies set welcome_email_sent_at = null where id = $1", [companyId]);
      return { status: "failed" };
    }
    return { status: preview ? "preview" : "sent", to: sent };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Welcome email failed", { companyId, detail: detail.slice(0, 200) });
    if (claimed) {
      await sql("update companies set welcome_email_sent_at = null where id = $1", [companyId]).catch(() => undefined);
    }
    return { status: "error", detail };
  }
}
