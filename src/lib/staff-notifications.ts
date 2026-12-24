import { brandedEmailHtml, escapeHtml } from "./email-template";
import { mailConfigured, sendMail, type MailResult } from "./mail";
import { SITE_URL } from "./site";

const EMPLOYEE_PORTAL_URL = `${SITE_URL.replace(/\/+$/, "")}/employee`;

export type StaffEmailContent = {
  subject: string;
  text: string;
  html: string;
};

export function buildPtoDecisionEmail(input: {
  employeeName: string;
  companyName: string;
  status: "approved" | "declined";
  startsOn: string;
  endsOn: string;
  hours: number;
}): StaffEmailContent {
  const label = input.status === "approved" ? "approved" : "declined";
  const subject = `Your time-off request (${input.startsOn} to ${input.endsOn}) was ${label}`;
  const lead = `Your time-off request with ${input.companyName} for ${input.startsOn} through ${input.endsOn} (${input.hours} hrs) has been ${label}.`;
  const text = [
    `Hi ${input.employeeName},`,
    "",
    lead,
    "",
    `View your schedule and PTO balance in the Employee Portal: ${EMPLOYEE_PORTAL_URL}`,
    "",
    "- Blossom Payroll",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(input.employeeName)},</p>`,
    `<p style="margin:0 0 18px;">${escapeHtml(lead)}</p>`,
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(EMPLOYEE_PORTAL_URL)}" style="display:inline-block;background:#1f3d33;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;">Open Employee Portal</a></p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: subject, bodyHtml }),
  };
}

export function buildShiftPublishedEmail(input: {
  employeeName: string;
  companyName: string;
  date: string;
  startTime: string;
  endTime: string;
  notes?: string;
}): StaffEmailContent {
  const subject = `New shift scheduled for ${input.date} at ${input.companyName}`;
  const lead = `You have a new shift on ${input.date} from ${input.startTime} to ${input.endTime} at ${input.companyName}.`;
  const notesLine = input.notes?.trim() ? `Notes: ${input.notes.trim()}` : "";
  const text = [
    `Hi ${input.employeeName},`,
    "",
    lead,
    ...(notesLine ? ["", notesLine] : []),
    "",
    `View your full schedule in the Employee Portal: ${EMPLOYEE_PORTAL_URL}`,
    "",
    "- Blossom Payroll",
  ].join("\n");

  const bodyHtml = [
    `<p style="margin:0 0 12px;">Hi ${escapeHtml(input.employeeName)},</p>`,
    `<p style="margin:0 0 12px;">${escapeHtml(lead)}</p>`,
    ...(notesLine ? [`<p style="margin:0 0 16px;color:#4a5d54;">${escapeHtml(notesLine)}</p>`] : []),
    `<p style="margin:0 0 18px;"><a href="${escapeHtml(EMPLOYEE_PORTAL_URL)}" style="display:inline-block;background:#1f3d33;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px;">View My Schedule</a></p>`,
  ].join("");

  return {
    subject,
    text,
    html: brandedEmailHtml({ title: subject, bodyHtml }),
  };
}

export async function notifyEmployeePtoDecision(input: {
  to: string;
  employeeName: string;
  companyName: string;
  status: "approved" | "declined";
  startsOn: string;
  endsOn: string;
  hours: number;
}): Promise<MailResult | null> {
  if (!input.to || !input.to.includes("@") || !mailConfigured()) return null;
  try {
    const email = buildPtoDecisionEmail(input);
    return await sendMail({
      to: input.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  } catch {
    return null;
  }
}

export async function notifyEmployeeShiftPublished(input: {
  to: string;
  employeeName: string;
  companyName: string;
  date: string;
  startTime: string;
  endTime: string;
  notes?: string;
}): Promise<MailResult | null> {
  if (!input.to || !input.to.includes("@") || !mailConfigured()) return null;
  try {
    const email = buildShiftPublishedEmail(input);
    return await sendMail({
      to: input.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  } catch {
    return null;
  }
}
