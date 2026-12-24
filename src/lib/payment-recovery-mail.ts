import { sql } from "./db";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { mailConfigured, sendMail, type MailResult } from "./mail";
import { SITE_URL } from "./site";

export const RECOVERY_SUPPORT_PHONE = "432-994-5563";

const sentInvoiceIds = new Set<string>();

export type FailedPaymentEmailInput = {
  companyName?: string;
  amountDueCents?: number | null;
  billingUrl?: string;
};

export type FailedPaymentEmailContent = {
  subject: string;
  text: string;
  html: string;
};

export function buildFailedPaymentEmail(input: FailedPaymentEmailInput): FailedPaymentEmailContent {
  const company = input.companyName?.trim() || "";
  const billingUrl = input.billingUrl?.trim() || `${SITE_URL.replace(/\/+$/, "")}/billing`;
  const amountText =
    typeof input.amountDueCents === "number" && Number.isFinite(input.amountDueCents) && input.amountDueCents > 0
      ? ` of $${(input.amountDueCents / 100).toFixed(2)}`
      : "";
  const subject = company
    ? `Action needed: update your payment method for ${company} on Blossom Payroll`
    : "Action needed: update your payment method on Blossom Payroll";
  const greeting = company ? `Hi ${company} team,` : "Hi there,";
  const lead = `Your most recent Blossom Payroll subscription payment${amountText} could not be processed.`;
  const impact =
    "Please update your card on file so your payroll workspace, time tracking, and Employee Portal stay active without interruption.";
  const help = `If you have any questions or want help over the phone, call us directly at ${RECOVERY_SUPPORT_PHONE} or reply to this email.`;

  const text = [
    greeting,
    "",
    lead,
    "",
    impact,
    "",
    "Update your payment method: " + billingUrl,
    "",
    help,
    "",
    "Gabriel Espinoza",
    "Blossom Payroll",
    RECOVERY_SUPPORT_PHONE,
  ].join("\n");

  const p = 'style="margin:0 0 16px;font-size:16px;line-height:1.7;"';
  const bodyHtml = [
    `<p ${p}>${escapeHtml(greeting)}</p>`,
    `<p ${p}>${escapeHtml(lead)}</p>`,
    `<p ${p}>${escapeHtml(impact)}</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="background:#1a6fe0;border-radius:999px;"><a href="${escapeHtml(billingUrl)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Update payment method</a></td></tr></table>`,
    `<p ${p}>${escapeHtml(help)}</p>`,
    `<p style="margin:20px 0 0;font-size:16px;line-height:1.7;">Gabriel Espinoza<br />Blossom Payroll<br />${RECOVERY_SUPPORT_PHONE}</p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: "Update your payment method",
      bodyHtml,
    }),
  };
}

export async function lookupCompanyBillingContact(companyId: number): Promise<{ email: string; companyName: string } | null> {
  const rows = await sql<{ email: string; company_name: string }>(
    `select a.email, c.name as company_name
     from companies c
     join company_memberships m on m.company_id = c.id and m.role = 'admin'
     join accounts a on a.id = m.account_id
     where c.id = $1
     order by m.id asc
     limit 1`,
    [companyId],
  ).catch(() => []);
  const row = rows[0];
  if (!row?.email) return null;
  return { email: row.email, companyName: row.company_name };
}

export async function sendFailedPaymentRecoveryEmail(
  input: {
    invoiceId: string;
    to?: string | null;
    companyId?: number | null;
    companyName?: string;
    amountDueCents?: number | null;
  },
  deps: {
    send?: typeof sendMail;
    configured?: () => boolean;
    lookupContact?: typeof lookupCompanyBillingContact;
  } = {},
): Promise<{ sent: boolean; skippedReason?: string; result?: MailResult }> {
  const key = input.invoiceId.trim();
  if (key && sentInvoiceIds.has(key)) {
    return { sent: false, skippedReason: "already_sent" };
  }
  const isConfigured = deps.configured ?? mailConfigured;
  if (!deps.send && !isConfigured()) {
    return { sent: false, skippedReason: "mail_not_configured" };
  }

  let recipient = input.to?.trim() || "";
  let companyName = input.companyName?.trim() || "";

  if ((!recipient || !companyName) && input.companyId) {
    const contact = await (deps.lookupContact ?? lookupCompanyBillingContact)(input.companyId);
    if (contact) {
      if (!recipient) recipient = contact.email;
      if (!companyName) companyName = contact.companyName;
    }
  }

  if (!recipient) {
    return { sent: false, skippedReason: "no_recipient" };
  }

  const email = buildFailedPaymentEmail({
    companyName,
    amountDueCents: input.amountDueCents,
  });
  const send = deps.send ?? sendMail;
  const result = await send({
    to: recipient,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });

  if (result.status === "sent" && key) {
    sentInvoiceIds.add(key);
  }
  return { sent: result.status === "sent", result };
}

export function resetFailedPaymentEmailCacheForTests(): void {
  sentInvoiceIds.clear();
}
