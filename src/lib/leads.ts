import { sql } from "./db";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { feedbackRecipients } from "./feedback";
import { sendMail } from "./mail";
import { HttpError, optionalString, requiredString } from "./validate";

export type LeadInput = {
  name: string;
  email: string;
  businessName: string;
  teamSize: string;
  contactPreference: string;
  note: string;
  sourcePage: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safePageUrl(value: unknown): string {
  const text = optionalString(value, "Page", 500);
  if (text === "") return "";
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString().slice(0, 500);
  } catch {
    return text.startsWith("/") ? text : "";
  }
}

export function parseLeadInput(body: Record<string, unknown>): LeadInput {
  const name = requiredString(body.name, "Your name", 120);
  const email = requiredString(body.email, "Work email", 120).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new HttpError(400, "Please check your work email.");
  const note = optionalString(body.note, "Note", 3000);
  const teamSize = optionalString(body.teamSize, "Team size", 40);
  return {
    name,
    email,
    businessName: optionalString(body.businessName, "Business name", 160),
    teamSize,
    contactPreference: optionalString(body.contactPreference, "Phone or best time", 160),
    note,
    sourcePage: safePageUrl(body.sourcePage),
  };
}

/** Same recipients as the review & suggestion box: Gabriel and Timothy, plus any configured admins. */
export function leadRecipients(): string[] {
  return feedbackRecipients();
}

export function buildLeadEmail(input: LeadInput, submittedAt: Date) {
  const who = input.businessName ? input.name + " (" + input.businessName + ")" : input.name;
  const subject = ("[Blossom Demo Request] " + who).slice(0, 180);
  const when =
    submittedAt.toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }) + " CT";

  const rows: Array<[string, string]> = [
    ["Name", input.name],
    ["Work email", input.email],
    ["Business", input.businessName || "Not given"],
    ["Team size", input.teamSize || "Not given"],
    ["Phone or best time", input.contactPreference || "Not given"],
  ];
  if (input.sourcePage) rows.push(["Sent from", input.sourcePage]);
  rows.push(["Submitted", when]);

  const note = input.note || "(No note)";
  const text = [
    "New demo / switch help request from blossompayroll.com",
    "",
    ...rows.map(([label, value]) => label + ": " + value),
    "",
    "Note:",
    note,
    "",
    "Reply to " + input.email + " to follow up.",
  ].join("\n");

  const tableRows = rows
    .map(
      ([label, value]) =>
        '<tr><td style="padding:6px 12px 6px 0;color:#5b6d86;font-size:14px;vertical-align:top;white-space:nowrap;">' +
        escapeHtml(label) +
        '</td><td style="padding:6px 0;font-size:14px;color:#10233f;vertical-align:top;">' +
        escapeHtml(value) +
        "</td></tr>",
    )
    .join("");
  const bodyHtml =
    '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Someone asked for a walkthrough or help switching to Blossom Payroll.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">' +
    tableRows +
    "</table>" +
    '<p style="margin:0 0 8px;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#5b6d86;font-weight:700;">Note</p>' +
    '<div style="white-space:pre-wrap;font-size:15px;line-height:1.7;color:#10233f;background:#f4f8ff;border:1px solid #d5e4f6;border-radius:16px;padding:16px;">' +
    escapeHtml(note) +
    "</div>" +
    '<p style="margin:16px 0 0;font-size:13px;color:#5b6d86;">Reply to ' +
    escapeHtml(input.email) +
    " to follow up.</p>";

  return { subject, text, html: brandedEmailHtml({ title: "New demo request", bodyHtml }) };
}

export async function saveLead(input: LeadInput, userAgent: string): Promise<number | null> {
  try {
    const rows = await sql<{ id: number }>(
      "insert into site_leads" +
        " (name, email, business_name, team_size, contact_preference, note, source_page, user_agent)" +
        " values ($1, $2, $3, $4, $5, $6, $7, $8)" +
        " returning id",
      [
        input.name,
        input.email,
        input.businessName,
        input.teamSize,
        input.contactPreference,
        input.note,
        input.sourcePage,
        userAgent.slice(0, 300),
      ],
    );
    return rows[0]?.id ?? null;
  } catch (error) {
    console.error("Could not store site lead", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function markLeadEmail(id: number | null, status: string, detail: string): Promise<void> {
  if (id == null) return;
  try {
    await sql("update site_leads set email_status = $2, email_detail = $3 where id = $1", [id, status, detail.slice(0, 500)]);
  } catch {
    // Status bookkeeping is best-effort.
  }
}

export async function deliverLeadEmail(
  input: LeadInput,
  submittedAt: Date,
): Promise<{ sent: string[]; failed: string[] }> {
  const email = buildLeadEmail(input, submittedAt);
  const results = await Promise.all(
    leadRecipients().map(async (to) => {
      try {
        const result = await sendMail({ to, subject: email.subject, text: email.text, html: email.html });
        return { to, ok: result.status === "sent" };
      } catch {
        return { to, ok: false };
      }
    }),
  );
  return {
    sent: results.filter((r) => r.ok).map((r) => r.to),
    failed: results.filter((r) => !r.ok).map((r) => r.to),
  };
}
