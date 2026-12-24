import { createHash } from "node:crypto";
import { discardUnconfirmedPasswordAccounts } from "./accounts";
import { assertBillingAllowsStaff } from "./billing-guard";
import { sql } from "./db";
import { blossomLogoUrl, BLOSSOM_LOGO_ALT } from "./email-template";
import { canonicalEmployeePortalUrl, canonicalOnboardingUrl, sendMail, type MailResult } from "./mail";
import { isValidAbaRouting } from "./nacha";
import { startOnboarding } from "./people";
import { asPayFrequency, payFrequencyLabel } from "./pay-schedule";
import { getCompanyProfile, listDepartments } from "./queries";
import { resolveAssignedRole } from "./roles";
import { randomToken } from "./session";
import type { PayFrequency } from "./types";
import {
  emailAddress,
  HttpError,
  isUniqueViolation,
  optionalString,
  payFrequency,
  requiredDate,
  requiredId,
  requiredNumber,
  requiredString,
} from "./validate";

export type OnboardingStatus = "offer_sent" | "offer_accepted" | "offer_declined" | "in_progress" | "pending_verification" | "verified";
export type I9Status = "not_started" | "section_1_complete" | "verified";
export type CitizenshipStatus = "us_citizen" | "noncitizen_national" | "lawful_permanent_resident" | "alien_authorized";
export type W4FilingStatus = "single" | "married" | "married_higher" | "head_of_household";

export type HireOffer = {
  id: number;
  companyId: number;
  employeeId: number | null;
  candidateId: number | null;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  roleId: number | null;
  departmentId: number;
  departmentName: string;
  payRate: number;
  payFrequency: PayFrequency;
  startDate: string;
  customMessage: string;
  status: OnboardingStatus;
  emailStatus: string;
  emailSubject: string;
  emailBody: string;
  offerSignature: string;
  offerSignedAt: string | null;
  declineReason: string;
  declinedAt: string | null;
  decidedAt: string | null;
  tokenExpiresAt: string;
  createdAt: string;
};

export type OnboardingRecord = {
  employeeId: number;
  companyId: number;
  offerId: number | null;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  departmentName: string;
  payRate: number;
  payFrequency: PayFrequency;
  startDate: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
  w4FilingStatus: string;
  w4ExtraWithholding: number;
  w4MultipleJobs: boolean;
  w4DependentsAmount: number;
  w4OtherIncome: number;
  w4Deductions: number;
  w4Exempt: boolean;
  w4CompletedAt: string | null;
  i9OfficialPdfUploaded: boolean;
  i9OfficialPdfFilename: string;
  bankName: string;
  bankRoutingLast4: string;
  bankAccountLast4: string;
  bankAccountType: string;
  detailsCompletedAt: string | null;
  i9LegalFirstName: string;
  i9LegalLastName: string;
  i9OtherLastNames: string;
  i9Address: string;
  i9DateOfBirth: string;
  i9SsnLast4: string;
  i9Citizenship: string;
  i9UscisNumberLast4: string;
  i9WorkAuthExpires: string;
  i9Attested: boolean;
  i9EmployeeSignature: string;
  i9EmployeeSignedAt: string | null;
  i9ListType: string;
  i9ListATitle: string;
  i9ListAAuthority: string;
  i9ListANumberLast4: string;
  i9ListAExpires: string;
  i9ListBTitle: string;
  i9ListBAuthority: string;
  i9ListBNumberLast4: string;
  i9ListBExpires: string;
  i9ListCTitle: string;
  i9ListCAuthority: string;
  i9ListCNumberLast4: string;
  i9ListCExpires: string;
  i9FirstDay: string;
  i9EmployerName: string;
  i9EmployerTitle: string;
  i9EmployerSignedAt: string | null;
  i9Status: I9Status;
  onboardingStatus: OnboardingStatus;
  verifiedByName: string;
  verifiedAt: string | null;
  offerSignature: string;
  offerSignedAt: string | null;
  customMessage: string;
  companyName: string;
};

export type OfferEmailPreview = {
  to: string;
  subject: string;
  body: string;
  html: string;
  status: MailResult["status"];
  detail: string;
  onboardingUrl: string;
  onboardingPath: string;
};

const ONBOARDING_LABELS: Record<OnboardingStatus, string> = {
  offer_sent: "Offer Sent",
  offer_accepted: "Offer Accepted",
  offer_declined: "Offer Declined",
  in_progress: "In Progress",
  pending_verification: "Pending Verification",
  verified: "Verified",
};

const I9_LABELS: Record<I9Status, string> = {
  not_started: "Not Started",
  section_1_complete: "Section 1 Complete",
  verified: "Verified",
};

export function onboardingStatusLabel(status: string): string {
  return ONBOARDING_LABELS[status as OnboardingStatus] ?? status;
}

export function i9StatusLabel(status: string): string {
  return I9_LABELS[status as I9Status] ?? status;
}

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function dateText(value: unknown): string {
  const raw = text(value);
  return raw ? raw.slice(0, 10) : "";
}

function stamp(value: unknown): string | null {
  const raw = text(value);
  return raw ? raw : null;
}

export function hashOnboardingToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function last4(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.slice(-4);
}

function asOnboardingStatus(value: string): OnboardingStatus {
  if (
    value === "offer_sent" ||
    value === "offer_accepted" ||
    value === "offer_declined" ||
    value === "in_progress" ||
    value === "pending_verification" ||
    value === "verified"
  ) {
    return value;
  }
  return "offer_sent";
}

function asI9Status(value: string): I9Status {
  if (value === "section_1_complete" || value === "verified") return value;
  return "not_started";
}

type OfferRow = {
  id: number;
  company_id: number;
  employee_id: number | null;
  candidate_id: number | null;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
  role_id: number | null;
  department_id: number;
  department_name: string;
  pay_rate: string | number;
  pay_frequency: string;
  start_date: string;
  custom_message: string;
  status: string;
  email_status: string;
  email_subject: string;
  email_body: string;
  offer_signature: string;
  offer_signed_at: string | null;
  decline_reason: string;
  declined_at: string | null;
  decided_at: string | null;
  token_expires_at: string;
  created_at: string;
};

function mapOffer(row: OfferRow): HireOffer {
  return {
    id: row.id,
    companyId: row.company_id,
    employeeId: row.employee_id,
    candidateId: row.candidate_id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    role: row.role,
    roleId: row.role_id,
    departmentId: row.department_id,
    departmentName: row.department_name,
    payRate: num(row.pay_rate),
    payFrequency: asPayFrequency(row.pay_frequency),
    startDate: dateText(row.start_date),
    customMessage: row.custom_message,
    status: asOnboardingStatus(row.status),
    emailStatus: row.email_status,
    emailSubject: row.email_subject,
    emailBody: row.email_body,
    offerSignature: row.offer_signature,
    offerSignedAt: stamp(row.offer_signed_at),
    declineReason: row.decline_reason ?? "",
    declinedAt: stamp(row.declined_at),
    decidedAt: stamp(row.decided_at),
    tokenExpiresAt: text(row.token_expires_at),
    createdAt: text(row.created_at),
  };
}

const offerSelect = `
  select o.id, o.company_id, o.employee_id, o.candidate_id, o.first_name, o.last_name, o.email, o.role, o.role_id,
         o.department_id, d.name as department_name, o.pay_rate, o.pay_frequency, o.start_date::text as start_date,
         o.custom_message, o.status, o.email_status, o.email_subject, o.email_body, o.offer_signature,
         o.offer_signed_at::text as offer_signed_at, o.decline_reason, o.declined_at::text as declined_at, o.decided_at::text as decided_at,
         o.token_expires_at::text as token_expires_at, o.created_at::text as created_at
  from hire_offers o
  join departments d on d.id = o.department_id
`;

export async function listOffers(companyId: number): Promise<HireOffer[]> {
  const rows = await sql<OfferRow>(`${offerSelect} where o.company_id = $1 order by o.id desc`, [companyId]);
  return rows.map(mapOffer);
}

export async function getOffer(companyId: number, id: number): Promise<HireOffer | null> {
  const rows = await sql<OfferRow>(`${offerSelect} where o.company_id = $1 and o.id = $2`, [companyId, id]);
  return rows[0] ? mapOffer(rows[0]) : null;
}

type OfferLetterInput = {
  companyName: string;
  firstName: string;
  lastName: string;
  role: string;
  departmentName: string;
  payRate: number;
  payFrequency: PayFrequency;
  startDate: string;
  customMessage: string;
};

function payScheduleLabel(frequency: PayFrequency): string {
  return payFrequencyLabel(frequency);
}

function formatOfferDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function offerLetterText(input: OfferLetterInput): string {
  const extra = input.customMessage.trim() ? `\n\n${input.customMessage.trim()}` : "";
  return [
    `${input.companyName}`,
    "Offer of Employment",
    "",
    `Dear ${input.firstName} ${input.lastName},`,
    "",
    `We are pleased to offer you the position of ${input.role} in ${input.departmentName}, starting ${formatOfferDate(input.startDate)}.`,
    `Pay: $${input.payRate.toFixed(2)} per hour, paid ${payScheduleLabel(input.payFrequency).toLowerCase()}.`,
    extra,
    "",
    "Employment is at will: this offer is not a contract for any specific length of employment, and either you or the company may end the employment relationship at any time, with or without cause or notice, except as otherwise required by law.",
    "",
    "Please review this offer, sign with your full legal name, create your Blossom Payroll login, and complete onboarding, including Form I-9 Section 1.",
  ]
    .filter((line, index, lines) => !(line === "" && lines[index - 1] === ""))
    .join("\n");
}

function emailBody(input: OfferLetterInput, letter: string, url: string): string {
  const extra = input.customMessage.trim() ? ["", "A note from your employer:", input.customMessage.trim()] : [];
  return [
    `Hello ${input.firstName},`,
    "",
    `We're happy to offer you the ${input.role} position at ${input.companyName}.`,
    "",
    `${input.companyName} sent you an offer letter through Blossom Payroll.`,
    "",
    "Offer summary",
    `Company: ${input.companyName}`,
    `Position: ${input.role}`,
    `Department: ${input.departmentName}`,
    `Compensation: $${input.payRate.toFixed(2)} per hour`,
    `Pay schedule: ${payScheduleLabel(input.payFrequency)}`,
    `Start date: ${formatOfferDate(input.startDate)}`,
    ...extra,
    "",
    letter,
    "",
    "Review Offer & Set Up Your Account:",
    url,
    "",
    "On that link you will:",
    "1. Review and sign your offer letter",
    "2. Create your password and login",
    "3. Complete your onboarding details",
    "4. Finish Form I-9 Section 1",
    "",
    `Employee Portal (anytime after setup): ${canonicalEmployeePortalUrl()}`,
    "You never need to create a company. Sign in through the Employee Portal to view your schedule, timesheets, pay stubs, W-2 summary, and job info.",
    "",
    "This onboarding link expires in 14 days. If the button does not open, copy and paste the URL above.",
    "If you did not expect this email, you can ignore it.",
    "",
    "Warmly,",
    `${input.companyName}`,
    "Blossom Payroll",
  ].join("\n");
}

export function offerLetterHtml(input: OfferLetterInput, url: string): string {
  const company = escapeHtml(input.companyName);
  const firstName = escapeHtml(input.firstName);
  const role = escapeHtml(input.role);
  const department = escapeHtml(input.departmentName);
  const payRate = escapeHtml(`$${input.payRate.toFixed(2)} per hour`);
  const schedule = escapeHtml(payScheduleLabel(input.payFrequency));
  const startDate = escapeHtml(formatOfferDate(input.startDate));
  const safeUrl = escapeHtml(url);
  const custom = input.customMessage.trim()
    ? `<p style="margin:20px 0 0;font-size:15px;line-height:1.6;color:#10233f;">${escapeHtml(input.customMessage.trim()).replace(/\n/g, "<br />")}</p>`
    : "";
  const row = (label: string, value: string) => `
                    <tr>
                      <td style="padding:10px 0;border-bottom:1px solid #d5e4f6;font-size:13px;color:#5b6d86;width:42%;">${label}</td>
                      <td style="padding:10px 0;border-bottom:1px solid #d5e4f6;font-size:15px;color:#10233f;font-weight:600;">${value}</td>
                    </tr>`;

  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f8ff;font-family:Arial,Helvetica,sans-serif;color:#10233f;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8ff;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #d5e4f6;">
            <tr>
              <td style="background:#fff7fb;padding:24px 32px;border-bottom:1px solid #f0d5e0;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:14px;">
                      <img src="${escapeHtml(blossomLogoUrl())}" width="72" height="72" alt="${BLOSSOM_LOGO_ALT}" style="display:block;width:72px;height:72px;border:0;border-radius:16px;background:#fff7fb;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <p style="margin:0;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#b4235a;font-weight:700;">Blossom Payroll</p>
                      <h1 style="margin:6px 0 0;font-size:26px;line-height:1.3;color:#0d3f8f;font-weight:700;">${company}</h1>
                      <p style="margin:8px 0 0;font-size:15px;color:#3d5270;">Offer letter and onboarding</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 12px;font-size:18px;line-height:1.5;color:#0d3f8f;">Hello ${firstName},</p>
                <p style="margin:0 0 20px;font-size:16px;line-height:1.7;color:#10233f;">
                  We&apos;re happy to offer you the ${role} position at ${company}. Review the details below, then use the button to sign your offer and set up your account.
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8ff;border:1px solid #d5e4f6;border-radius:18px;padding:8px 20px;">
                  <tr>
                    <td>
                      <p style="margin:12px 0 4px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#e2558a;font-weight:700;">Offer summary</p>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                        ${row("Company", company)}
                        ${row("Position / Role", role)}
                        ${row("Department", department)}
                        ${row("Compensation / Pay Rate", payRate)}
                        ${row("Pay Schedule", schedule)}
                        ${row("Start Date", startDate)}
                      </table>
                    </td>
                  </tr>
                </table>
                ${custom}
                <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#3d5270;">Employment is at will: this offer is not a contract for any specific length of employment, and either you or the company may end the employment relationship at any time, with or without cause or notice, except as otherwise required by law.</p>
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px;">
                  <tr>
                    <td style="background:#1a6fe0;border-radius:999px;">
                      <a href="${safeUrl}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Review Offer &amp; Set Up Your Account</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:20px 0 8px;font-size:15px;font-weight:700;color:#0d3f8f;">What you will complete on that link</p>
                <ol style="margin:0;padding:0 0 0 20px;font-size:15px;line-height:1.7;color:#10233f;">
                  <li>Review and sign your offer letter</li>
                  <li>Create your password and login</li>
                  <li>Complete your onboarding details</li>
                  <li>Finish Form I-9 Section 1</li>
                </ol>
                <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#10233f;background:#f4f8ff;border:1px solid #d5e4f6;border-radius:14px;padding:12px 16px;">
                  <strong>Employee Portal:</strong> After setup, sign in anytime at <a href="${escapeHtml(canonicalEmployeePortalUrl())}" style="color:#1a6fe0;">${escapeHtml(canonicalEmployeePortalUrl())}</a>. You never need to create a company - your schedule, timesheets, pay stubs, W-2 summary, and job info all live there.
                </p>
                <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#5b6d86;">
                  This onboarding link expires in 14 days. If the button does not work, copy and paste this URL into your browser:
                </p>
                <p style="margin:8px 0 0;font-size:13px;line-height:1.6;word-break:break-all;">
                  <a href="${safeUrl}" style="color:#1a6fe0;">${safeUrl}</a>
                </p>
                <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#5b6d86;">
                  If you did not expect this email, you can ignore it.
                </p>
                <p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:#10233f;">
                  Warmly,<br />${company}<br />Blossom Payroll
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function letterInput(offer: HireOffer, companyName: string): OfferLetterInput {
  return {
    companyName,
    firstName: offer.firstName,
    lastName: offer.lastName,
    role: offer.role,
    departmentName: offer.departmentName,
    payRate: offer.payRate,
    payFrequency: offer.payFrequency,
    startDate: offer.startDate,
    customMessage: offer.customMessage,
  };
}

async function deliverOfferEmail(offer: HireOffer, companyName: string, token: string): Promise<OfferEmailPreview> {
  const onboardingUrl = canonicalOnboardingUrl(token);
  const input = letterInput(offer, companyName);
  const letter = offerLetterText(input);
  const subject = `Welcome to ${companyName}: your offer letter and onboarding`;
  const body = emailBody(input, letter, onboardingUrl);
  const html = offerLetterHtml(input, onboardingUrl);
  const result = await sendMail({ to: offer.email, subject, text: body, html });
  await sql(
    `update hire_offers
     set email_status = $1, email_subject = $2, email_body = $3, updated_at = now()
     where id = $4 and company_id = $5`,
    [result.status, subject, body, offer.id, offer.companyId],
  );
  return {
    to: offer.email,
    subject,
    body,
    html,
    status: result.status,
    detail: result.detail,
    onboardingUrl,
    onboardingPath: `/onboarding/${token}`,
  };
}

export async function createOffer(
  companyId: number,
  companyName: string,
  createdBy: string,
  input: Record<string, unknown>,
): Promise<{ offer: HireOffer; email: OfferEmailPreview }> {
  await assertBillingAllowsStaff(companyId);
  const firstName = requiredString(input.firstName, "First name", 60);
  const lastName = requiredString(input.lastName, "Last name", 60);
  const email = emailAddress(input.email);
  const assignedRole = await resolveAssignedRole(companyId, input.roleId, input.role);
  const departments = await listDepartments(companyId);
  const departmentId = requiredId(input.departmentId ?? assignedRole.departmentId, "Department");
  if (!departments.some((department) => department.id === departmentId)) {
    throw new HttpError(400, "Department was not found.");
  }
  const payRate = requiredNumber(input.payRate ?? assignedRole.defaultPayRate, "Pay rate");
  if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
  const company = await getCompanyProfile(companyId);
  const frequency = input.payFrequency == null ? asPayFrequency(company.pay_schedule) : payFrequency(input.payFrequency);
  const startDate = requiredDate(input.startDate, "Start date");
  const customMessage = optionalString(input.customMessage, "Custom offer message", 2000);
  const candidateId = input.candidateId == null || input.candidateId === "" ? null : requiredId(input.candidateId, "Candidate");

  const existingEmployee = await sql<{ id: number }>(
    "select id from employees where company_id = $1 and lower(email) = $2",
    [companyId, email],
  );
  if (existingEmployee[0]) throw new HttpError(409, "That email is already in the directory.");

  if (candidateId) {
    const candidate = await sql<{ id: number; stage: string }>(
      `select c.id, c.stage
       from candidates c
       join job_openings o on o.id = c.opening_id
       where c.id = $1 and o.company_id = $2`,
      [candidateId, companyId],
    );
    if (!candidate[0]) throw new HttpError(404, "Candidate was not found.");
    if (candidate[0].stage === "declined") {
      throw new HttpError(400, "This candidate declined. Reopen the application before sending an offer letter.");
    }
  }

  const token = randomToken();
  let employeeId = 0;
  try {
    const insertedEmployee = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, role_id, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, flat_withholding_override)
       values ($1, $2, $3, $4, $5, $6, $7, 0, 0, $8, 'staff', 'employee', $9, $10, $11, 'active', false)
       returning id`,
      [
        companyId,
        firstName,
        lastName,
        assignedRole.name,
        assignedRole.id,
        departmentId,
        Math.round(payRate * 100) / 100,
        frequency,
        optionalString(input.phone, "Phone", 40),
        email,
        startDate,
      ],
    );
    employeeId = insertedEmployee[0].id;
    await discardUnconfirmedPasswordAccounts(email);
    await startOnboarding(companyId, employeeId);

    const insertedOffer = await sql<{ id: number }>(
      `insert into hire_offers
        (company_id, employee_id, candidate_id, first_name, last_name, email, role, role_id, department_id, pay_rate, pay_frequency, start_date, custom_message, status, token_hash, token_expires_at, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'offer_sent', $14, now() + interval '14 days', $15)
       returning id`,
      [
        companyId,
        employeeId,
        candidateId,
        firstName,
        lastName,
        email,
        assignedRole.name,
        assignedRole.id,
        departmentId,
        Math.round(payRate * 100) / 100,
        frequency,
        startDate,
        customMessage,
        hashOnboardingToken(token),
        createdBy,
      ],
    );

    await sql(
      `insert into employee_onboarding (company_id, employee_id, offer_id, phone, onboarding_status, i9_status)
       values ($1, $2, $3, $4, 'offer_sent', 'not_started')
       on conflict (employee_id) do update set
         offer_id = excluded.offer_id,
         phone = excluded.phone,
         onboarding_status = 'offer_sent',
         i9_status = 'not_started',
         updated_at = now()`,
      [companyId, employeeId, insertedOffer[0].id, optionalString(input.phone, "Phone", 40)],
    );

    if (candidateId) {
      await sql("update candidates set stage = 'hired', employee_id = $1 where id = $2", [employeeId, candidateId]);
    }

    const offer = await getOffer(companyId, insertedOffer[0].id);
    if (!offer) throw new HttpError(500, "Could not save the offer.");
    const emailPreview = await deliverOfferEmail(offer, companyName, token);
    const refreshed = await getOffer(companyId, offer.id);
    return { offer: refreshed ?? offer, email: emailPreview };
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, "That email already has an offer or directory record.");
    throw error;
  }
}

export async function createOfferForExistingEmployee(
  companyId: number,
  companyName: string,
  createdBy: string,
  employee: {
    id: number;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    roleId: number | null;
    departmentId: number;
    payRate: number;
    payFrequency: PayFrequency;
    hireDate: string;
    phone: string;
  },
  customMessage = "",
): Promise<{ offer: HireOffer; email: OfferEmailPreview }> {
  const email = emailAddress(employee.email);
  const existingOffer = await sql<{ id: number }>(
    "select id from hire_offers where company_id = $1 and lower(email) = $2",
    [companyId, email],
  );
  if (existingOffer[0]) throw new HttpError(409, "That email already has an offer letter.");

  const token = randomToken();
  try {
    const existingTasks = await sql<{ id: number }>(
      "select id from onboarding_tasks where employee_id = $1 limit 1",
      [employee.id],
    );
    if (!existingTasks[0]) await startOnboarding(companyId, employee.id);

    const insertedOffer = await sql<{ id: number }>(
      `insert into hire_offers
        (company_id, employee_id, candidate_id, first_name, last_name, email, role, role_id, department_id, pay_rate, pay_frequency, start_date, custom_message, status, token_hash, token_expires_at, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'offer_sent', $14, now() + interval '14 days', $15)
       returning id`,
      [
        companyId,
        employee.id,
        null,
        employee.firstName,
        employee.lastName,
        email,
        employee.role,
        employee.roleId,
        employee.departmentId,
        Math.round(employee.payRate * 100) / 100,
        employee.payFrequency,
        employee.hireDate,
        customMessage,
        hashOnboardingToken(token),
        createdBy,
      ],
    );

    await sql(
      `insert into employee_onboarding (company_id, employee_id, offer_id, phone, onboarding_status, i9_status)
       values ($1, $2, $3, $4, 'offer_sent', 'not_started')
       on conflict (employee_id) do update set
         offer_id = excluded.offer_id,
         phone = excluded.phone,
         onboarding_status = 'offer_sent',
         i9_status = 'not_started',
         updated_at = now()`,
      [companyId, employee.id, insertedOffer[0].id, employee.phone],
    );

    const offer = await getOffer(companyId, insertedOffer[0].id);
    if (!offer) throw new HttpError(500, "Could not save the offer.");
    const emailPreview = await deliverOfferEmail(offer, companyName, token);
    const refreshed = await getOffer(companyId, offer.id);
    return { offer: refreshed ?? offer, email: emailPreview };
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, "That email already has an offer or directory record.");
    throw error;
  }
}

export async function resendOffer(companyId: number, companyName: string, offerId: number): Promise<{ offer: HireOffer; email: OfferEmailPreview }> {
  const offer = await getOffer(companyId, offerId);
  if (!offer) throw new HttpError(404, "Offer was not found.");
  if (offer.status !== "offer_sent" && offer.status !== "offer_declined") {
    throw new HttpError(409, "This offer already has a decision. Send a new offer if the candidate should respond again.");
  }
  const token = randomToken();
  await sql(
    `update hire_offers
     set token_hash = $1, token_expires_at = now() + interval '14 days', status = 'offer_sent',
         decline_reason = '', declined_at = null, decided_at = null, offer_signature = '', offer_signed_at = null, updated_at = now()
     where id = $2 and company_id = $3`,
    [hashOnboardingToken(token), offerId, companyId],
  );
  if (offer.status === "offer_declined") await reopenDeclinedOffer(offer);
  const email = await deliverOfferEmail(offer, companyName, token);
  const refreshed = await getOffer(companyId, offerId);
  return { offer: refreshed ?? offer, email };
}

export async function offerByToken(token: string): Promise<(HireOffer & { companyName: string; expired: boolean }) | null> {
  if (!token || token.length < 20) return null;
  const rows = await sql<OfferRow & { company_name: string; expired: boolean | number }>(
    `select o.id, o.company_id, o.employee_id, o.candidate_id, o.first_name, o.last_name, o.email, o.role, o.role_id,
            o.department_id, d.name as department_name, o.pay_rate, o.pay_frequency, o.start_date::text as start_date,
            o.custom_message, o.status, o.email_status, o.email_subject, o.email_body, o.offer_signature,
            o.offer_signed_at::text as offer_signed_at, o.decline_reason, o.declined_at::text as declined_at, o.decided_at::text as decided_at,
            o.token_expires_at::text as token_expires_at, o.created_at::text as created_at,
            c.name as company_name,
            case when o.token_expires_at > now() then false else true end as expired
     from hire_offers o
     join departments d on d.id = o.department_id
     join companies c on c.id = o.company_id
     where o.token_hash = $1`,
    [hashOnboardingToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return { ...mapOffer(row), companyName: row.company_name ?? "", expired: Boolean(row.expired) };
}

export async function publicOnboardingState(token: string) {
  const offer = await offerByToken(token);
  if (!offer) throw new HttpError(404, "This onboarding link is invalid.");
  if (offer.expired && offer.status === "offer_sent") throw new HttpError(410, "This onboarding link has expired. Ask the company to resend it.");
  if (!offer.employeeId) throw new HttpError(404, "This onboarding link is invalid.");
  const record = await getOnboardingRecord(offer.companyId, offer.employeeId);
  const account = await sql<{ id: number }>("select id from password_accounts where email = $1", [offer.email]);
  const letter = offerLetterText({
    companyName: offer.companyName,
    firstName: offer.firstName,
    lastName: offer.lastName,
    role: offer.role,
    departmentName: offer.departmentName,
    payRate: offer.payRate,
    payFrequency: offer.payFrequency,
    startDate: offer.startDate,
    customMessage: offer.customMessage,
  });
  return {
    companyName: offer.companyName,
    firstName: offer.firstName,
    lastName: offer.lastName,
    email: offer.email,
    role: offer.role,
    departmentName: offer.departmentName,
    payRate: offer.payRate,
    payFrequency: offer.payFrequency,
    startDate: offer.startDate,
    customMessage: offer.customMessage,
    letter,
    offerSignature: offer.offerSignature,
    offerSignedAt: offer.offerSignedAt,
    declineReason: offer.declineReason,
    declinedAt: offer.declinedAt,
    decided: offer.status !== "offer_sent",
    expired: offer.expired,
    accountExists: Boolean(account[0]),
    onboardingStatus: record?.onboardingStatus ?? offer.status,
    i9Status: record?.i9Status ?? "not_started",
    detailsCompleted: Boolean(record?.detailsCompletedAt),
    w4Completed: Boolean(record?.w4CompletedAt) || Boolean(record?.w4FilingStatus),
    i9Completed: record?.i9Status === "section_1_complete" || record?.i9Status === "verified",
    i9OfficialPdfUploaded: Boolean(record?.i9OfficialPdfUploaded),
    i9OfficialPdfFilename: record?.i9OfficialPdfFilename ?? "",
    record: record
      ? {
          phone: record.phone,
          addressLine1: record.addressLine1,
          addressLine2: record.addressLine2,
          city: record.city,
          state: record.state,
          postalCode: record.postalCode,
          emergencyName: record.emergencyName,
          emergencyPhone: record.emergencyPhone,
          emergencyRelation: record.emergencyRelation,
          w4FilingStatus: record.w4FilingStatus,
          w4ExtraWithholding: record.w4ExtraWithholding,
          w4MultipleJobs: record.w4MultipleJobs,
          w4DependentsAmount: record.w4DependentsAmount,
          w4OtherIncome: record.w4OtherIncome,
          w4Deductions: record.w4Deductions,
          w4Exempt: record.w4Exempt,
          bankName: record.bankName,
          bankRoutingLast4: record.bankRoutingLast4,
          bankAccountLast4: record.bankAccountLast4,
          bankAccountType: record.bankAccountType,
        }
      : null,
  };
}

async function requireOpenOffer(token: string) {
  const offer = await offerByToken(token);
  if (!offer) throw new HttpError(404, "This onboarding link is invalid.");
  if (offer.expired) throw new HttpError(410, "This onboarding link has expired. Ask the company to resend it.");
  if (!offer.employeeId) throw new HttpError(404, "This onboarding link is invalid.");
  if (offer.status === "offer_declined") throw new HttpError(409, "This offer was already declined.");
  return offer as HireOffer & { companyName: string; expired: boolean; employeeId: number };
}

function assertOfferUndecided(offer: HireOffer) {
  if (offer.status !== "offer_sent") {
    throw new HttpError(409, "This offer already has a decision and cannot be changed.");
  }
}

export async function acceptOffer(token: string, signatureValue: unknown) {
  const offer = await requireOpenOffer(token);
  assertOfferUndecided(offer);
  const signature = requiredString(signatureValue, "Full legal name", 120);
  if (signature.trim().split(/\s+/).length < 2) {
    throw new HttpError(400, "Type your full legal name to sign the offer.");
  }
  await sql(
    `update hire_offers
     set offer_signature = $1, offer_signed_at = now(), decided_at = now(), status = 'offer_accepted', updated_at = now()
     where id = $2 and company_id = $3 and status = 'offer_sent'`,
    [signature, offer.id, offer.companyId],
  );
  await sql(
    `update employee_onboarding
     set onboarding_status = 'offer_accepted', updated_at = now()
     where employee_id = $1 and company_id = $2`,
    [offer.employeeId, offer.companyId],
  );
  if (offer.candidateId) {
    await sql("update candidates set stage = 'hired' where id = $1", [offer.candidateId]);
  }
  return publicOnboardingState(token);
}

export async function declineOffer(token: string, reasonValue: unknown) {
  const offer = await requireOpenOffer(token);
  assertOfferUndecided(offer);
  const reason = optionalString(reasonValue, "Decline reason", 500);
  await sql(
    `update hire_offers
     set status = 'offer_declined', decline_reason = $1, declined_at = now(), decided_at = now(), updated_at = now()
     where id = $2 and company_id = $3 and status = 'offer_sent'`,
    [reason, offer.id, offer.companyId],
  );
  await sql(
    `update employee_onboarding
     set onboarding_status = 'offer_declined', decline_reason = $1, updated_at = now()
     where employee_id = $2 and company_id = $3`,
    [reason, offer.employeeId, offer.companyId],
  );
  await sql("update employees set status = 'inactive', updated_at = now() where id = $1 and company_id = $2", [
    offer.employeeId,
    offer.companyId,
  ]);
  if (offer.candidateId) {
    await sql("update candidates set stage = 'declined' where id = $1", [offer.candidateId]);
  }
  return publicOnboardingState(token);
}

async function reopenDeclinedOffer(offer: HireOffer) {
  if (offer.employeeId) {
    await sql("update employees set status = 'active', updated_at = now() where id = $1 and company_id = $2", [
      offer.employeeId,
      offer.companyId,
    ]);
    await sql(
      `update employee_onboarding
       set onboarding_status = 'offer_sent', decline_reason = '', updated_at = now()
       where employee_id = $1 and company_id = $2`,
      [offer.employeeId, offer.companyId],
    );
  }
}

export async function markAccountCreated(token: string) {
  const offer = await requireOpenOffer(token);
  if (!offer.offerSignedAt && offer.status === "offer_sent") {
    throw new HttpError(400, "Sign the offer letter before creating a password.");
  }
  await sql(
    `update employee_onboarding
     set onboarding_status = case
       when onboarding_status in ('offer_sent', 'offer_accepted') then 'in_progress'
       else onboarding_status
     end, updated_at = now()
     where employee_id = $1 and company_id = $2`,
    [offer.employeeId, offer.companyId],
  );
  await sql(
    `update hire_offers
     set status = case when status in ('offer_sent', 'offer_accepted') then 'in_progress' else status end, updated_at = now()
     where id = $1 and company_id = $2`,
    [offer.id, offer.companyId],
  );
}

export const ACH_AUTHORIZATION_VERSION = "2026-12-24-v1";

export async function saveOnboardingDetails(
  token: string,
  input: Record<string, unknown>,
  meta: { clientIp?: string } = {},
) {
  const offer = await requireOpenOffer(token);
  if (!offer.offerSignedAt) throw new HttpError(400, "Sign the offer letter first.");
  const phone = requiredString(input.phone, "Phone", 40);
  const addressLine1 = requiredString(input.addressLine1, "Street address", 120);
  const addressLine2 = optionalString(input.addressLine2, "Address line 2", 120);
  const city = requiredString(input.city, "City", 80);
  const state = requiredString(input.state, "State", 40);
  const postalCode = requiredString(input.postalCode, "ZIP code", 20);
  const emergencyName = requiredString(input.emergencyName, "Emergency contact name", 80);
  const emergencyPhone = requiredString(input.emergencyPhone, "Emergency contact phone", 40);
  const emergencyRelation = requiredString(input.emergencyRelation, "Emergency contact relationship", 40);
  const filingRaw = optionalString(input.w4FilingStatus, "W-4 filing status", 40);
  const filing = filingRaw || "";
  if (filing && filing !== "single" && filing !== "married" && filing !== "married_higher" && filing !== "head_of_household") {
    throw new HttpError(400, "Choose a W-4 filing status.");
  }
  const extra = input.w4ExtraWithholding == null || input.w4ExtraWithholding === "" ? 0 : requiredNumber(input.w4ExtraWithholding, "Extra withholding");
  if (extra < 0 || extra > 10000) throw new HttpError(400, "Extra withholding must be a dollar amount between 0 and 10000.");

  const bankName = optionalString(input.bankName, "Bank name", 80);
  const routing = optionalString(input.bankRouting, "Routing number", 9);
  const account = optionalString(input.bankAccount, "Account number", 17);
  const accountType = input.bankAccountType === "savings" ? "savings" : input.bankAccountType === "checking" ? "checking" : "";
  const bankSubmitted = Boolean(routing || account || bankName);
  if (bankSubmitted) {
    if (input.achAuthorized !== true) {
      throw new HttpError(
        400,
        "Check the direct deposit ACH authorization box to save your bank details, or clear the bank fields to skip direct deposit.",
      );
    }
    if (!/^\d{9}$/.test(routing)) throw new HttpError(400, "Routing number must be 9 digits.");
    if (!isValidAbaRouting(routing)) {
      throw new HttpError(400, "Routing number is not valid. Check the 9 digits on your check or bank statement.");
    }
    if (!/^\d{4,17}$/.test(account)) throw new HttpError(400, "Account number must be 4 to 17 digits.");
    if (!accountType) throw new HttpError(400, "Choose checking or savings.");
    const { encryptSecret, last4 } = await import("./crypto-secret");
    await sql(
      `update employees
       set phone = $1, bank_routing = $2, bank_account = $3, bank_account_type = $4, bank_last4 = $5,
           ach_authorized_at = now(), ach_authorized_version = $8, ach_authorized_ip = $9, updated_at = now()
       where id = $6 and company_id = $7`,
      [
        phone,
        encryptSecret(routing),
        encryptSecret(account),
        accountType,
        last4(account),
        offer.employeeId,
        offer.companyId,
        ACH_AUTHORIZATION_VERSION,
        (meta.clientIp ?? "").slice(0, 64),
      ],
    );
  } else {
    await sql(
      `update employees set phone = $1, updated_at = now() where id = $2 and company_id = $3`,
      [phone, offer.employeeId, offer.companyId],
    );
  }
  if (/^[A-Za-z]{2}$/.test(state)) {
    await sql(`update employees set tax_state = $1, updated_at = now() where id = $2 and company_id = $3`, [
      state.toUpperCase(),
      offer.employeeId,
      offer.companyId,
    ]);
  }

  await sql(
    `update employee_onboarding
     set phone = $1, address_line1 = $2, address_line2 = $3, city = $4, state = $5, postal_code = $6,
         emergency_name = $7, emergency_phone = $8, emergency_relation = $9,
         w4_filing_status = case when $10 <> '' then $10 else w4_filing_status end,
         w4_extra_withholding = case when $10 <> '' then $11 else w4_extra_withholding end,
         w4_completed_at = case when $10 <> '' then now() else w4_completed_at end,
         bank_name = $12, bank_routing_last4 = $13, bank_account_last4 = $14, bank_account_type = $15,
         details_completed_at = now(),
         onboarding_status = case when i9_status in ('section_1_complete', 'verified') then 'pending_verification' else 'in_progress' end,
         updated_at = now()
     where employee_id = $16 and company_id = $17`,
    [
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      emergencyName,
      emergencyPhone,
      emergencyRelation,
      filing,
      extra,
      bankName,
      routing ? last4(routing) : "",
      account ? last4(account) : "",
      accountType,
      offer.employeeId,
      offer.companyId,
    ],
  );
  await sql(
    `update hire_offers set status = (
       select onboarding_status from employee_onboarding where employee_id = $1
     ), updated_at = now()
     where id = $2 and company_id = $3`,
    [offer.employeeId, offer.id, offer.companyId],
  );
  return publicOnboardingState(token);
}

function moneyAmount(value: unknown, label: string, max: number): number {
  if (value == null || value === "") return 0;
  const amount = requiredNumber(value, label);
  if (amount < 0 || amount > max) throw new HttpError(400, `${label} must be between 0 and ${max}.`);
  return Math.round(amount * 100) / 100;
}

export async function saveW4Onboarding(token: string, input: Record<string, unknown>) {
  const offer = await requireOpenOffer(token);
  const record = await getOnboardingRecord(offer.companyId, offer.employeeId);
  if (!record?.detailsCompletedAt) throw new HttpError(400, "Finish onboarding details before Form W-4.");
  const exempt = input.w4Exempt === true || input.w4Exempt === "true";
  const filing = exempt ? "single" : requiredString(input.w4FilingStatus, "W-4 filing status", 40);
  if (!exempt && filing !== "single" && filing !== "married" && filing !== "married_higher" && filing !== "head_of_household") {
    throw new HttpError(400, "Choose a W-4 filing status.");
  }
  const multipleJobs = input.w4MultipleJobs === true || input.w4MultipleJobs === "true" || filing === "married_higher";
  const dependents = moneyAmount(input.w4DependentsAmount, "Dependents credit", 100000);
  const otherIncome = moneyAmount(input.w4OtherIncome, "Other income", 1000000);
  const deductions = moneyAmount(input.w4Deductions, "Deductions", 1000000);
  const extra = moneyAmount(input.w4ExtraWithholding, "Extra withholding", 10000);
  await sql(
    `update employee_onboarding
     set w4_filing_status = $1, w4_extra_withholding = $2, w4_multiple_jobs = $3, w4_dependents_amount = $4,
         w4_other_income = $5, w4_deductions = $6, w4_exempt = $7, w4_completed_at = now(), updated_at = now()
     where employee_id = $8 and company_id = $9`,
    [filing, extra, multipleJobs, dependents, otherIncome, deductions, exempt, offer.employeeId, offer.companyId],
  );
  return publicOnboardingState(token);
}

export async function saveI9Section1(token: string, input: Record<string, unknown>) {
  const offer = await requireOpenOffer(token);
  const record = await getOnboardingRecord(offer.companyId, offer.employeeId);
  if (!record?.detailsCompletedAt) throw new HttpError(400, "Finish onboarding details before Form I-9.");
  if (!record.w4CompletedAt && !record.w4FilingStatus) throw new HttpError(400, "Finish Form W-4 withholding before Form I-9.");
  const legalFirst = requiredString(input.legalFirstName, "Legal first name", 60);
  const legalLast = requiredString(input.legalLastName, "Legal last name", 60);
  const otherLast = optionalString(input.otherLastNames, "Other last names", 80);
  const address = requiredString(input.address, "Address", 200);
  const dob = requiredDate(input.dateOfBirth, "Date of birth");
  const citizenship = requiredString(input.citizenship, "Citizenship status", 40);
  if (
    citizenship !== "us_citizen" &&
    citizenship !== "noncitizen_national" &&
    citizenship !== "lawful_permanent_resident" &&
    citizenship !== "alien_authorized"
  ) {
    throw new HttpError(400, "Choose a citizenship or work-authorization status.");
  }
  const workAuthExpires =
    citizenship === "alien_authorized" || citizenship === "lawful_permanent_resident"
      ? optionalString(input.workAuthExpires, "Work authorization expiration", 10)
      : "";
  if (citizenship === "alien_authorized" && !workAuthExpires) {
    throw new HttpError(400, "Enter the work authorization expiration date.");
  }
  if (workAuthExpires) requiredDate(workAuthExpires, "Work authorization expiration");
  const ssnLast4 = optionalString(input.ssnLast4, "SSN last 4", 4);
  if (ssnLast4 && !/^\d{4}$/.test(ssnLast4)) throw new HttpError(400, "Enter only the last 4 digits of the SSN.");
  const uscis = optionalString(input.uscisNumber, "USCIS or A-Number", 20);
  if (input.attested !== true) throw new HttpError(400, "Confirm the Form I-9 attestation.");
  const signature = requiredString(input.signature, "Employee signature", 120);

  await sql(
    `update employee_onboarding
     set i9_legal_first_name = $1, i9_legal_last_name = $2, i9_other_last_names = $3, i9_address = $4,
         i9_date_of_birth = $5, i9_ssn_last4 = $6, i9_citizenship = $7, i9_uscis_number_last4 = $8,
         i9_work_auth_expires = $9, i9_attested = $10, i9_employee_signature = $11, i9_employee_signed_at = now(),
         i9_status = case when i9_status = 'verified' then 'verified' else 'section_1_complete' end,
         onboarding_status = case when onboarding_status = 'verified' then 'verified' else 'pending_verification' end,
         updated_at = now()
     where employee_id = $12 and company_id = $13`,
    [
      legalFirst,
      legalLast,
      otherLast,
      address,
      dob,
      ssnLast4,
      citizenship,
      uscis ? last4(uscis) : "",
      workAuthExpires || null,
      true,
      signature,
      offer.employeeId,
      offer.companyId,
    ],
  );
  await sql(
    `update hire_offers
     set status = case when status = 'verified' then 'verified' else 'pending_verification' end, updated_at = now()
     where id = $1 and company_id = $2`,
    [offer.id, offer.companyId],
  );
  return publicOnboardingState(token);
}

type OnboardingRow = Record<string, unknown>;

function mapRecord(row: OnboardingRow): OnboardingRecord {
  return {
    employeeId: Number(row.employee_id),
    companyId: Number(row.company_id),
    offerId: row.offer_id == null ? null : Number(row.offer_id),
    firstName: text(row.first_name),
    lastName: text(row.last_name),
    email: text(row.email),
    role: text(row.role),
    departmentName: text(row.department_name),
    payRate: num(row.pay_rate as string | number),
    payFrequency: asPayFrequency(row.pay_frequency),
    startDate: dateText(row.hire_date),
    phone: text(row.phone),
    addressLine1: text(row.address_line1),
    addressLine2: text(row.address_line2),
    city: text(row.city),
    state: text(row.state),
    postalCode: text(row.postal_code),
    emergencyName: text(row.emergency_name),
    emergencyPhone: text(row.emergency_phone),
    emergencyRelation: text(row.emergency_relation),
    w4FilingStatus: text(row.w4_filing_status),
    w4ExtraWithholding: num(row.w4_extra_withholding as string | number),
    w4MultipleJobs: row.w4_multiple_jobs === true || row.w4_multiple_jobs === 1,
    w4DependentsAmount: num((row.w4_dependents_amount as string | number) ?? 0),
    w4OtherIncome: num((row.w4_other_income as string | number) ?? 0),
    w4Deductions: num((row.w4_deductions as string | number) ?? 0),
    w4Exempt: row.w4_exempt === true || row.w4_exempt === 1,
    w4CompletedAt: stamp(row.w4_completed_at),
    i9OfficialPdfUploaded: Boolean(text(row.i9_official_pdf_filename)) && Number(row.i9_official_pdf_byte_size ?? 0) > 0,
    i9OfficialPdfFilename: text(row.i9_official_pdf_filename),
    bankName: text(row.bank_name),
    bankRoutingLast4: text(row.bank_routing_last4),
    bankAccountLast4: text(row.bank_account_last4),
    bankAccountType: text(row.bank_account_type),
    detailsCompletedAt: stamp(row.details_completed_at),
    i9LegalFirstName: text(row.i9_legal_first_name),
    i9LegalLastName: text(row.i9_legal_last_name),
    i9OtherLastNames: text(row.i9_other_last_names),
    i9Address: text(row.i9_address),
    i9DateOfBirth: dateText(row.i9_date_of_birth),
    i9SsnLast4: text(row.i9_ssn_last4),
    i9Citizenship: text(row.i9_citizenship),
    i9UscisNumberLast4: text(row.i9_uscis_number_last4),
    i9WorkAuthExpires: dateText(row.i9_work_auth_expires),
    i9Attested: Boolean(row.i9_attested),
    i9EmployeeSignature: text(row.i9_employee_signature),
    i9EmployeeSignedAt: stamp(row.i9_employee_signed_at),
    i9ListType: text(row.i9_list_type),
    i9ListATitle: text(row.i9_list_a_title),
    i9ListAAuthority: text(row.i9_list_a_authority),
    i9ListANumberLast4: text(row.i9_list_a_number_last4),
    i9ListAExpires: dateText(row.i9_list_a_expires),
    i9ListBTitle: text(row.i9_list_b_title),
    i9ListBAuthority: text(row.i9_list_b_authority),
    i9ListBNumberLast4: text(row.i9_list_b_number_last4),
    i9ListBExpires: dateText(row.i9_list_b_expires),
    i9ListCTitle: text(row.i9_list_c_title),
    i9ListCAuthority: text(row.i9_list_c_authority),
    i9ListCNumberLast4: text(row.i9_list_c_number_last4),
    i9ListCExpires: dateText(row.i9_list_c_expires),
    i9FirstDay: dateText(row.i9_first_day),
    i9EmployerName: text(row.i9_employer_name),
    i9EmployerTitle: text(row.i9_employer_title),
    i9EmployerSignedAt: stamp(row.i9_employer_signed_at),
    i9Status: asI9Status(text(row.i9_status)),
    onboardingStatus: asOnboardingStatus(text(row.onboarding_status)),
    verifiedByName: text(row.verified_by_name),
    verifiedAt: stamp(row.verified_at),
    offerSignature: text(row.offer_signature),
    offerSignedAt: stamp(row.offer_signed_at),
    customMessage: text(row.custom_message),
    companyName: text(row.company_name),
  };
}

const recordSelect = `
  select o.employee_id, o.company_id, o.offer_id, e.first_name, e.last_name, e.email, e.role, d.name as department_name,
         e.pay_rate, e.pay_frequency, e.hire_date::text as hire_date, o.phone, o.address_line1, o.address_line2, o.city, o.state, o.postal_code,
         o.emergency_name, o.emergency_phone, o.emergency_relation, o.w4_filing_status, o.w4_extra_withholding,
         o.w4_multiple_jobs, o.w4_dependents_amount, o.w4_other_income, o.w4_deductions, o.w4_exempt, o.w4_completed_at::text as w4_completed_at,
         o.i9_official_pdf_filename, o.i9_official_pdf_byte_size,
         o.bank_name, o.bank_routing_last4, o.bank_account_last4, o.bank_account_type, o.details_completed_at::text as details_completed_at,
         o.i9_legal_first_name, o.i9_legal_last_name, o.i9_other_last_names, o.i9_address, o.i9_date_of_birth::text as i9_date_of_birth,
         o.i9_ssn_last4, o.i9_citizenship, o.i9_uscis_number_last4, o.i9_work_auth_expires::text as i9_work_auth_expires,
         o.i9_attested, o.i9_employee_signature, o.i9_employee_signed_at::text as i9_employee_signed_at,
         o.i9_list_type, o.i9_list_a_title, o.i9_list_a_authority, o.i9_list_a_number_last4, o.i9_list_a_expires::text as i9_list_a_expires,
         o.i9_list_b_title, o.i9_list_b_authority, o.i9_list_b_number_last4, o.i9_list_b_expires::text as i9_list_b_expires,
         o.i9_list_c_title, o.i9_list_c_authority, o.i9_list_c_number_last4, o.i9_list_c_expires::text as i9_list_c_expires,
         o.i9_first_day::text as i9_first_day, o.i9_employer_name, o.i9_employer_title, o.i9_employer_signed_at::text as i9_employer_signed_at,
         o.i9_status, o.onboarding_status, o.verified_by_name, o.verified_at::text as verified_at,
         h.offer_signature, h.offer_signed_at::text as offer_signed_at, h.custom_message, c.name as company_name
  from employee_onboarding o
  join employees e on e.id = o.employee_id
  join departments d on d.id = e.department_id
  join companies c on c.id = o.company_id
  left join hire_offers h on h.id = o.offer_id
`;

export async function ensureOnboardingRecord(companyId: number, employeeId: number): Promise<void> {
  const employee = await sql<{ id: number; phone: string }>(
    "select id, phone from employees where id = $1 and company_id = $2",
    [employeeId, companyId],
  );
  if (!employee[0]) throw new HttpError(404, "Employee was not found.");
  await sql(
    `insert into employee_onboarding (company_id, employee_id, phone, onboarding_status, i9_status)
     values ($1, $2, $3, 'verified', 'not_started')
     on conflict (employee_id) do nothing`,
    [companyId, employeeId, employee[0].phone],
  );
}

export async function getOnboardingRecord(companyId: number, employeeId: number): Promise<OnboardingRecord | null> {
  await ensureOnboardingRecord(companyId, employeeId).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === 404) return;
    throw error;
  });
  const rows = await sql<OnboardingRow>(`${recordSelect} where o.company_id = $1 and o.employee_id = $2`, [companyId, employeeId]);
  return rows[0] ? mapRecord(rows[0]) : null;
}

export async function listOnboardingRecords(companyId: number): Promise<OnboardingRecord[]> {
  const employees = await sql<{ id: number }>("select id from employees where company_id = $1", [companyId]);
  for (const employee of employees) {
    await ensureOnboardingRecord(companyId, employee.id);
  }
  const rows = await sql<OnboardingRow>(`${recordSelect} where o.company_id = $1 order by e.last_name, e.first_name`, [companyId]);
  return rows.map(mapRecord);
}

export async function verifyOnboarding(companyId: number, employeeId: number, verifierName: string) {
  const record = await getOnboardingRecord(companyId, employeeId);
  if (!record) throw new HttpError(404, "Employee was not found.");
  if (record.onboardingStatus !== "pending_verification" && record.onboardingStatus !== "verified") {
    throw new HttpError(400, "The employee still needs to finish onboarding before verification.");
  }
  await sql(
    `update employee_onboarding
     set onboarding_status = 'verified', verified_by_name = $1, verified_at = now(), updated_at = now()
     where employee_id = $2 and company_id = $3`,
    [verifierName, employeeId, companyId],
  );
  if (record.offerId) {
    await sql("update hire_offers set status = 'verified', updated_at = now() where id = $1 and company_id = $2", [
      record.offerId,
      companyId,
    ]);
  }
  return getOnboardingRecord(companyId, employeeId);
}

function optionalDate(value: unknown, label: string): string | null {
  const raw = optionalString(value, label, 10);
  if (!raw) return null;
  return requiredDate(raw, label);
}

export async function completeI9Section2(companyId: number, employeeId: number, input: Record<string, unknown>) {
  const record = await getOnboardingRecord(companyId, employeeId);
  if (!record) throw new HttpError(404, "Employee was not found.");
  if (record.i9Status !== "section_1_complete" && record.i9Status !== "verified") {
    throw new HttpError(400, "Form I-9 Section 1 must be complete before employer verification.");
  }
  const listType = requiredString(input.listType, "Document list", 2);
  if (listType !== "A" && listType !== "BC") throw new HttpError(400, "Choose List A or List B and List C.");
  const firstDay = requiredDate(input.firstDay, "First day of employment");
  const employerName = requiredString(input.employerName, "Employer name", 80);
  const employerTitle = requiredString(input.employerTitle, "Employer title", 80);

  const listATitle = listType === "A" ? requiredString(input.listATitle, "List A document title", 80) : "";
  const listAAuthority = listType === "A" ? requiredString(input.listAAuthority, "List A issuing authority", 80) : "";
  const listANumber = listType === "A" ? last4(requiredString(input.listANumber, "List A document number", 40)) : "";
  const listAExpires = listType === "A" ? optionalDate(input.listAExpires, "List A expiration") : null;
  const listBTitle = listType === "BC" ? requiredString(input.listBTitle, "List B document title", 80) : "";
  const listBAuthority = listType === "BC" ? requiredString(input.listBAuthority, "List B issuing authority", 80) : "";
  const listBNumber = listType === "BC" ? last4(requiredString(input.listBNumber, "List B document number", 40)) : "";
  const listBExpires = listType === "BC" ? optionalDate(input.listBExpires, "List B expiration") : null;
  const listCTitle = listType === "BC" ? requiredString(input.listCTitle, "List C document title", 80) : "";
  const listCAuthority = listType === "BC" ? requiredString(input.listCAuthority, "List C issuing authority", 80) : "";
  const listCNumber = listType === "BC" ? last4(requiredString(input.listCNumber, "List C document number", 40)) : "";
  const listCExpires = listType === "BC" ? optionalDate(input.listCExpires, "List C expiration") : null;
  if (listType === "A" && !listANumber) throw new HttpError(400, "Enter the List A document number.");
  if (listType === "BC" && (!listBNumber || !listCNumber)) throw new HttpError(400, "Enter the List B and List C document numbers.");

  await sql(
    `update employee_onboarding
     set i9_list_type = $1,
         i9_list_a_title = $2, i9_list_a_authority = $3, i9_list_a_number_last4 = $4, i9_list_a_expires = $5,
         i9_list_b_title = $6, i9_list_b_authority = $7, i9_list_b_number_last4 = $8, i9_list_b_expires = $9,
         i9_list_c_title = $10, i9_list_c_authority = $11, i9_list_c_number_last4 = $12, i9_list_c_expires = $13,
         i9_first_day = $14, i9_employer_name = $15, i9_employer_title = $16, i9_employer_signed_at = now(),
         i9_status = 'verified', updated_at = now()
     where employee_id = $17 and company_id = $18`,
    [
      listType,
      listATitle,
      listAAuthority,
      listANumber,
      listAExpires,
      listBTitle,
      listBAuthority,
      listBNumber,
      listBExpires,
      listCTitle,
      listCAuthority,
      listCNumber,
      listCExpires,
      firstDay,
      employerName,
      employerTitle,
      employeeId,
      companyId,
    ],
  );
  await sql(
    `update onboarding_tasks
     set done = true
     where employee_id = $1 and title = 'I-9 Verification'`,
    [employeeId],
  );
  return getOnboardingRecord(companyId, employeeId);
}

export async function statusesForCompany(companyId: number): Promise<Map<number, { onboardingStatus: OnboardingStatus; i9Status: I9Status; offerId: number | null }>> {
  const records = await listOnboardingRecords(companyId);
  return new Map(
    records.map((record) => [
      record.employeeId,
      { onboardingStatus: record.onboardingStatus, i9Status: record.i9Status, offerId: record.offerId },
    ]),
  );
}
