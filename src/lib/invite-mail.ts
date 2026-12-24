import { brandedEmailHtml, escapeHtml } from "./email-template";
import { canonicalEmployeePortalUrl } from "./mail";
import { SITE_URL } from "./site";

export function buildTeamInviteEmail(input: { companyName: string; role: "admin" | "manager" | "employee" }) {
  const portalUrl = input.role === "employee" ? canonicalEmployeePortalUrl() : `${SITE_URL.replace(/\/+$/, "")}/signin`;
  const company = input.companyName.trim() || "your employer";
  const isEmployee = input.role === "employee";
  const subject = isEmployee
    ? `Your Employee Portal invite from ${company} on Blossom Payroll`
    : `You're invited to join ${company} on Blossom Payroll`;
  const lead = isEmployee
    ? `${company} invited you to the Blossom Payroll Employee Portal.`
    : `${company} invited you to join their workspace on Blossom Payroll as a ${input.role}.`;
  const note = isEmployee
    ? "You never need to create a company. Sign in or create your employee login with this email address to view your schedule, time clock, timesheets, pay stubs, W-2 summary, and job info."
    : "Sign in or create your account with this email address to open your team workspace.";

  const text = [
    "Hi there,",
    "",
    lead,
    "",
    note,
    "",
    `Open ${isEmployee ? "Employee Portal" : "Blossom Payroll"}: ${portalUrl}`,
    "",
    "Blossom Payroll · 432-994-5563",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">Hi there,</p>`,
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">${escapeHtml(lead)}</p>`,
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.7;">${escapeHtml(note)}</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="background:#1a6fe0;border-radius:999px;"><a href="${escapeHtml(portalUrl)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${isEmployee ? "Open Employee Portal" : "Open Blossom Payroll"}</a></td></tr></table>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: isEmployee ? "Your Employee Portal is ready" : `Join ${company}`,
      bodyHtml,
    }),
  };
}
