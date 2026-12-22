import { sql } from "./db";
import { brandedEmailHtml, escapeHtml } from "./email-template";
import { sendMail } from "./mail";
import { superAdminEmails } from "./super-admin";
import { HttpError, optionalString, requiredString } from "./validate";

export const FEEDBACK_CATEGORIES = ["suggestion", "review", "issue", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  suggestion: "Suggestion",
  review: "Review",
  issue: "Issue / bug",
  other: "Other",
};

export type FeedbackSubmitter = {
  kind: "visitor" | "signed-in";
  name: string;
  email: string;
  role: string;
  companyId: number | null;
  companyName: string;
};

export type FeedbackInput = {
  category: FeedbackCategory;
  rating: number | null;
  message: string;
  name: string;
  email: string;
  pageUrl: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseFeedbackCategory(value: unknown): FeedbackCategory {
  if (value == null || value === "") return "suggestion";
  if (typeof value === "string" && (FEEDBACK_CATEGORIES as readonly string[]).includes(value)) {
    return value as FeedbackCategory;
  }
  throw new HttpError(400, "Choose suggestion, review, issue, or other.");
}

export function parseFeedbackRating(value: unknown): number | null {
  if (value == null || value === "" || value === 0) return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
    throw new HttpError(400, "Rating must be between 1 and 5 stars.");
  }
  return parsed;
}

function optionalEmail(value: unknown): string {
  const email = optionalString(value, "Email", 120).toLowerCase();
  if (email === "") return "";
  if (!EMAIL_PATTERN.test(email)) throw new HttpError(400, "Email is invalid.");
  return email;
}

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

export function parseFeedbackInput(body: Record<string, unknown>): FeedbackInput {
  const message = requiredString(body.message, "Your review or suggestion", 5000);
  if (message.length < 3) throw new HttpError(400, "Please write a little more so we know what you mean.");
  return {
    category: parseFeedbackCategory(body.category),
    rating: parseFeedbackRating(body.rating),
    message,
    name: optionalString(body.name, "Name", 120),
    email: optionalEmail(body.email),
    pageUrl: safePageUrl(body.pageUrl),
  };
}

/** True when the hidden honeypot field was filled in (almost always a bot). */
export function isHoneypotTripped(body: Record<string, unknown>): boolean {
  return typeof body.website === "string" && body.website.trim() !== "";
}

function addEmails(target: Set<string>, values: Array<string | undefined>) {
  for (const value of values) {
    if (!value) continue;
    for (const part of value.split(/[,;\s]+/)) {
      const email = part.trim().toLowerCase();
      if (email !== "" && EMAIL_PATTERN.test(email)) target.add(email);
    }
  }
}

/**
 * Everyone who should receive reviews and suggestions: the built-in Super Admins
 * (Gabriel Espinoza and Timothy Galloway), anything in SUPER_ADMIN_EMAIL /
 * SUPER_ADMIN_EMAILS, and the optional FEEDBACK_RECIPIENT_EMAILS list.
 */
export function feedbackRecipients(): string[] {
  const emails = new Set<string>();
  addEmails(emails, superAdminEmails());
  addEmails(emails, [process.env.FEEDBACK_RECIPIENT_EMAILS]);
  return [...emails];
}

function stars(rating: number | null): string {
  if (rating == null) return "";
  return "★".repeat(rating) + "☆".repeat(5 - rating) + " (" + rating + "/5)";
}

function roleLabel(role: string): string {
  switch (role) {
    case "admin":
      return "Company admin";
    case "specialist":
      return "Payroll specialist";
    case "manager":
      return "Manager";
    case "employee":
      return "Employee";
    case "super-admin":
      return "Super Admin";
    default:
      return role;
  }
}

export function buildFeedbackEmail(input: FeedbackInput, submitter: FeedbackSubmitter, submittedAt: Date) {
  const category = CATEGORY_LABELS[input.category];
  const who = submitter.name || submitter.email || "Anonymous visitor";
  const subject = (
    "[Blossom " + category + "] " + (submitter.kind === "signed-in" ? "From " : "Visitor: ") + who
  ).slice(0, 180);
  const when =
    submittedAt.toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }) + " CT";

  const rows: Array<[string, string]> = [
    ["Type", category],
    ["Rating", stars(input.rating) || "Not given"],
    ["Submitted by", submitter.kind === "signed-in" ? "Signed-in user" : "Website visitor (not signed in)"],
    ["Name", submitter.name || "Not given"],
    ["Email", submitter.email || "Not given"],
  ];
  if (submitter.kind === "signed-in") {
    if (submitter.role) rows.push(["Role", roleLabel(submitter.role)]);
    if (submitter.companyName) rows.push(["Company", submitter.companyName]);
  }
  if (input.pageUrl) rows.push(["Page", input.pageUrl]);
  rows.push(["Submitted", when]);

  const text = [
    "New " + category.toLowerCase() + " from blossompayroll.com",
    "",
    ...rows.map(([label, value]) => label + ": " + value),
    "",
    "Message:",
    input.message,
    ...(submitter.email ? ["", "Reply to " + submitter.email + " to respond."] : []),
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
    '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">A new ' +
    escapeHtml(category.toLowerCase()) +
    " was submitted through the review &amp; suggestion box.</p>" +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">' +
    tableRows +
    "</table>" +
    '<p style="margin:0 0 8px;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#5b6d86;font-weight:700;">Message</p>' +
    '<div style="white-space:pre-wrap;font-size:15px;line-height:1.7;color:#10233f;background:#f4f8ff;border:1px solid #d5e4f6;border-radius:16px;padding:16px;">' +
    escapeHtml(input.message) +
    "</div>" +
    (submitter.email
      ? '<p style="margin:16px 0 0;font-size:13px;color:#5b6d86;">Reply to ' + escapeHtml(submitter.email) + " to respond.</p>"
      : "");

  return { subject, text, html: brandedEmailHtml({ title: "New " + category.toLowerCase(), bodyHtml }) };
}

export async function saveFeedback(
  input: FeedbackInput,
  submitter: FeedbackSubmitter,
  userAgent: string,
): Promise<number | null> {
  try {
    const rows = await sql<{ id: number }>(
      "insert into site_feedback" +
        " (category, rating, message, submitter_name, submitter_email, submitter_kind, submitter_role, company_id, company_name, page_url, user_agent)" +
        " values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)" +
        " returning id",
      [
        input.category,
        input.rating,
        input.message,
        submitter.name,
        submitter.email,
        submitter.kind,
        submitter.role,
        submitter.companyId,
        submitter.companyName,
        input.pageUrl,
        userAgent.slice(0, 300),
      ],
    );
    return rows[0]?.id ?? null;
  } catch (error) {
    console.error("Could not store site feedback", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function markFeedbackEmail(id: number | null, status: string, detail: string): Promise<void> {
  if (id == null) return;
  try {
    await sql("update site_feedback set email_status = $2, email_detail = $3 where id = $1", [id, status, detail.slice(0, 500)]);
  } catch {
    // Status bookkeeping is best-effort.
  }
}

export async function deliverFeedbackEmail(
  input: FeedbackInput,
  submitter: FeedbackSubmitter,
  submittedAt: Date,
): Promise<{ sent: string[]; failed: string[] }> {
  const email = buildFeedbackEmail(input, submitter, submittedAt);
  const recipients = feedbackRecipients();
  const results = await Promise.all(
    recipients.map(async (to) => {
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
