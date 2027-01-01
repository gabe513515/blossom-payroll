import { createHash } from "node:crypto";
import { writeAudit } from "./audit";
import { encryptSecret, last4 as secretLast4 } from "./crypto-secret";
import { sql } from "./db";
import { canonicalOnboardingUrl, sendMail } from "./mail";
import { isValidAbaRouting } from "./nacha";
import { ACH_AUTHORIZATION_VERSION, ensureOnboardingRecord } from "./offers";
import { randomToken } from "./session";
import { HttpError } from "./validate";

export const SELF_ONBOARDING_DEFAULT_DAYS = 7;
export const SELF_ONBOARDING_MAX_DAYS = 30;

export const W4_FILING_STATUSES = ["single", "married", "married_higher", "head_of_household"] as const;
export const I9_CITIZENSHIP_STATUSES = [
  "us_citizen",
  "noncitizen_national",
  "lawful_permanent_resident",
  "alien_authorized",
] as const;

export type SelfOnboardingInviteStatus = "pending" | "completed" | "expired" | "revoked";

export type SelfOnboardingInvite = {
  id: number;
  employeeId: number;
  employeeName: string;
  email: string;
  status: SelfOnboardingInviteStatus;
  expiresAt: string;
  usedAt: string | null;
  emailedAt: string | null;
  createdAt: string;
};

export function hashSelfOnboardingToken(token: string): string {
  return createHash("sha256").update("self-onboarding:" + token).digest("base64url");
}

export function clampInviteDays(value: unknown): number {
  if (value == null || value === "") return SELF_ONBOARDING_DEFAULT_DAYS;
  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed)) return SELF_ONBOARDING_DEFAULT_DAYS;
  return Math.min(SELF_ONBOARDING_MAX_DAYS, Math.max(1, Math.floor(parsed)));
}

export function selfOnboardingInviteStatus(row: {
  usedAt: string | null;
  revokedAt: string | null;
  expiresAt: string;
  now?: Date;
}): SelfOnboardingInviteStatus {
  if (row.usedAt) return "completed";
  if (row.revokedAt) return "revoked";
  const expires = new Date(row.expiresAt).getTime();
  const now = (row.now ?? new Date()).getTime();
  if (Number.isFinite(expires) && expires <= now) return "expired";
  return "pending";
}

type InviteRow = {
  id: number;
  company_id: number;
  employee_id: number;
  email: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  emailed_at: string | null;
  created_at: string;
  first_name: string;
  last_name: string;
  company_name: string;
  employee_status: string;
};

const inviteSelect = `select i.id, i.company_id, i.employee_id, i.email,
    i.expires_at::text as expires_at, i.used_at::text as used_at, i.revoked_at::text as revoked_at,
    i.emailed_at::text as emailed_at, i.created_at::text as created_at,
    e.first_name, e.last_name, e.status as employee_status, c.name as company_name
  from employee_self_onboarding_invites i
  join employees e on e.id = i.employee_id
  join companies c on c.id = i.company_id`;

function mapInvite(row: InviteRow): SelfOnboardingInvite {
  return {
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    employeeName: (row.first_name + " " + row.last_name).trim(),
    email: row.email ?? "",
    status: selfOnboardingInviteStatus({ usedAt: row.used_at, revokedAt: row.revoked_at, expiresAt: row.expires_at }),
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    emailedAt: row.emailed_at,
    createdAt: row.created_at,
  };
}

function cleanEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!email) return "";
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
  return email;
}

export async function listSelfOnboardingInvites(companyId: number): Promise<SelfOnboardingInvite[]> {
  const rows = await sql<InviteRow>(inviteSelect + " where i.company_id = $1 order by i.id desc limit 100", [companyId]);
  return rows.map(mapInvite);
}

export async function createSelfOnboardingInvite(input: {
  companyId: number;
  employeeId: number;
  email?: unknown;
  sendEmail?: boolean;
  expiresInDays?: unknown;
  actorSub: string;
  actorEmail: string;
}): Promise<{ invite: SelfOnboardingInvite; onboardingUrl: string; onboardingPath: string; emailStatus: string }> {
  const employees = await sql<{ id: number; first_name: string; last_name: string; email: string; status: string }>(
    "select id, first_name, last_name, email, status from employees where id = $1 and company_id = $2",
    [input.employeeId, input.companyId],
  );
  const employee = employees[0];
  if (!employee) throw new HttpError(404, "Employee was not found.");
  if (employee.status === "terminated" || employee.status === "inactive") {
    throw new HttpError(400, "Reactivate this employee before sending a self-onboarding link.");
  }
  const email = cleanEmail(input.email) || cleanEmail(employee.email ?? "");
  if (input.sendEmail && !email) throw new HttpError(400, "Add an email address to send the self-onboarding link.");
  const days = clampInviteDays(input.expiresInDays);
  const token = randomToken();

  // A new link replaces any earlier unused link for the same employee.
  await sql(
    `update employee_self_onboarding_invites set revoked_at = now()
     where company_id = $1 and employee_id = $2 and used_at is null and revoked_at is null`,
    [input.companyId, input.employeeId],
  );
  const inserted = await sql<{ id: number }>(
    `insert into employee_self_onboarding_invites (company_id, employee_id, email, token_hash, expires_at, created_by)
     values ($1, $2, $3, $4, $5, $6)
     returning id`,
    [
      input.companyId,
      input.employeeId,
      email,
      hashSelfOnboardingToken(token),
      // Computed in JS (UTC "YYYY-MM-DD HH:MM:SS") so Postgres and the SQLite fallback store the same value.
      new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " "),
      input.actorSub,
    ],
  );
  await ensureOnboardingRecord(input.companyId, input.employeeId);

  const onboardingUrl = canonicalOnboardingUrl(token);
  let emailStatus = "not_requested";
  if (input.sendEmail) {
    const company = await sql<{ name: string }>("select name from companies where id = $1", [input.companyId]);
    const companyName = company[0]?.name || "your employer";
    const result = await sendMail({
      to: email,
      subject: companyName + ": complete your new-hire onboarding",
      text:
        "Hi " + employee.first_name + ",\n\n" +
        companyName + " invited you to complete your new-hire onboarding with Blossom Payroll.\n\n" +
        "Open your secure link (no password needed):\n" + onboardingUrl + "\n\n" +
        "You will enter your legal name, address, emergency contact, Form W-4 withholding, Form I-9 details, and optional direct deposit.\n\n" +
        "This link expires in " + days + " day" + (days === 1 ? "" : "s") + " and can be used once.\n",
    });
    emailStatus = result.status;
    if (result.status === "sent") {
      await sql("update employee_self_onboarding_invites set emailed_at = now() where id = $1", [inserted[0].id]);
    }
  }

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "employee.self_onboarding_invite_created",
    entityType: "employee",
    entityId: input.employeeId,
    newValues: { inviteId: inserted[0].id, expiresInDays: days, emailed: Boolean(input.sendEmail), emailStatus },
  });

  const rows = await sql<InviteRow>(inviteSelect + " where i.id = $1", [inserted[0].id]);
  return { invite: mapInvite(rows[0]), onboardingUrl, onboardingPath: "/onboarding/" + token, emailStatus };
}

export async function revokeSelfOnboardingInvite(input: {
  companyId: number;
  inviteId: number;
  actorSub: string;
  actorEmail: string;
}): Promise<void> {
  const rows = await sql<{ id: number; employee_id: number }>(
    `update employee_self_onboarding_invites set revoked_at = now()
     where id = $1 and company_id = $2 and used_at is null and revoked_at is null
     returning id, employee_id`,
    [input.inviteId, input.companyId],
  );
  if (!rows[0]) throw new HttpError(404, "That self-onboarding link is no longer active.");
  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "employee.self_onboarding_invite_revoked",
    entityType: "employee",
    entityId: rows[0].employee_id,
    newValues: { inviteId: input.inviteId },
  });
}

async function inviteByToken(token: string): Promise<InviteRow | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const rows = await sql<InviteRow>(inviteSelect + " where i.token_hash = $1", [hashSelfOnboardingToken(token)]);
  return rows[0] ?? null;
}

export type SelfOnboardingPublicState = {
  kind: "self_onboarding";
  companyName: string;
  firstName: string;
  lastName: string;
  email: string;
  status: SelfOnboardingInviteStatus;
  expiresAt: string;
  prefill: {
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    state: string;
    postalCode: string;
    emergencyName: string;
    emergencyPhone: string;
    emergencyRelation: string;
  };
};

export async function selfOnboardingState(token: string): Promise<SelfOnboardingPublicState | null> {
  const invite = await inviteByToken(token);
  if (!invite) return null;
  const status = selfOnboardingInviteStatus({
    usedAt: invite.used_at,
    revokedAt: invite.revoked_at,
    expiresAt: invite.expires_at,
  });
  const records = await sql<{
    phone: string; address_line1: string; address_line2: string; city: string; state: string; postal_code: string;
    emergency_name: string; emergency_phone: string; emergency_relation: string;
  }>(
    `select phone, address_line1, address_line2, city, state, postal_code, emergency_name, emergency_phone, emergency_relation
     from employee_onboarding where employee_id = $1 and company_id = $2`,
    [invite.employee_id, invite.company_id],
  );
  const r = records[0];
  return {
    kind: "self_onboarding",
    companyName: invite.company_name,
    firstName: invite.first_name,
    lastName: invite.last_name,
    email: invite.email,
    status,
    expiresAt: invite.expires_at,
    prefill: {
      phone: r?.phone ?? "",
      addressLine1: r?.address_line1 ?? "",
      addressLine2: r?.address_line2 ?? "",
      city: r?.city ?? "",
      state: r?.state ?? "",
      postalCode: r?.postal_code ?? "",
      emergencyName: r?.emergency_name ?? "",
      emergencyPhone: r?.emergency_phone ?? "",
      emergencyRelation: r?.emergency_relation ?? "",
    },
  };
}

function str(value: unknown, label: string, max: number, required = true): string {
  const text = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  if (required && !text) throw new HttpError(400, label + " is required.");
  if (text.length > max) throw new HttpError(400, label + " must be " + max + " characters or fewer.");
  return text;
}

function money(value: unknown, label: string, max: number): number {
  if (value == null || value === "") return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new HttpError(400, label + " must be between 0 and " + max + ".");
  return Math.round(n * 100) / 100;
}

function isoDate(value: unknown, label: string, required = true): string {
  const text = str(value, label, 10, required);
  if (!text) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(new Date(text + "T00:00:00Z").getTime())) {
    throw new HttpError(400, label + " must be a valid date.");
  }
  return text;
}

export type SelfOnboardingSubmission = {
  legalFirstName: string;
  legalLastName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
  w4Exempt: boolean;
  w4FilingStatus: string;
  w4MultipleJobs: boolean;
  w4DependentsAmount: number;
  w4OtherIncome: number;
  w4Deductions: number;
  w4ExtraWithholding: number;
  i9OtherLastNames: string;
  dateOfBirth: string;
  citizenship: string;
  ssnLast4: string;
  workAuthExpires: string;
  i9Signature: string;
  bankSubmitted: boolean;
  bankName: string;
  routing: string;
  account: string;
  accountType: string;
};

/** Pure validation for a self-onboarding submission (throws HttpError 400 on bad input). */
export function validateSelfOnboardingSubmission(input: Record<string, unknown>): SelfOnboardingSubmission {
  const legalFirstName = str(input.legalFirstName, "Legal first name", 60);
  const legalLastName = str(input.legalLastName, "Legal last name", 60);
  const phone = str(input.phone, "Phone", 40);
  const addressLine1 = str(input.addressLine1, "Street address", 120);
  const addressLine2 = str(input.addressLine2, "Address line 2", 120, false);
  const city = str(input.city, "City", 80);
  const state = str(input.state, "State", 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new HttpError(400, "State must be a 2-letter code, like TX.");
  const postalCode = str(input.postalCode, "ZIP code", 10);
  if (!/^\d{5}(-\d{4})?$/.test(postalCode)) throw new HttpError(400, "ZIP code must be 5 digits.");
  const emergencyName = str(input.emergencyName, "Emergency contact name", 80);
  const emergencyPhone = str(input.emergencyPhone, "Emergency contact phone", 40);
  const emergencyRelation = str(input.emergencyRelation, "Emergency contact relationship", 40);

  const w4Exempt = input.w4Exempt === true || input.w4Exempt === "true";
  const w4FilingStatus = w4Exempt ? "single" : str(input.w4FilingStatus, "W-4 filing status", 40);
  if (!(W4_FILING_STATUSES as readonly string[]).includes(w4FilingStatus)) throw new HttpError(400, "Choose a W-4 filing status.");
  const w4MultipleJobs = input.w4MultipleJobs === true || input.w4MultipleJobs === "true" || w4FilingStatus === "married_higher";
  const w4DependentsAmount = money(input.w4DependentsAmount, "Dependents credit", 100000);
  const w4OtherIncome = money(input.w4OtherIncome, "Other income", 1000000);
  const w4Deductions = money(input.w4Deductions, "Deductions", 1000000);
  const w4ExtraWithholding = money(input.w4ExtraWithholding, "Extra withholding", 10000);

  const i9OtherLastNames = str(input.i9OtherLastNames, "Other last names", 80, false);
  const dateOfBirth = isoDate(input.dateOfBirth, "Date of birth");
  const citizenship = str(input.citizenship, "Citizenship status", 40);
  if (!(I9_CITIZENSHIP_STATUSES as readonly string[]).includes(citizenship)) {
    throw new HttpError(400, "Choose a citizenship or work-authorization status.");
  }
  const workAuthExpires =
    citizenship === "alien_authorized" || citizenship === "lawful_permanent_resident"
      ? isoDate(input.workAuthExpires, "Work authorization expiration", citizenship === "alien_authorized")
      : "";
  const ssnLast4 = str(input.ssnLast4, "SSN last 4", 4, false);
  if (ssnLast4 && !/^\d{4}$/.test(ssnLast4)) throw new HttpError(400, "Enter only the last 4 digits of the SSN.");
  if (input.i9Attested !== true && input.i9Attested !== "true") {
    throw new HttpError(400, "Check the Form I-9 attestation box to confirm your information is true.");
  }
  const i9Signature = str(input.i9Signature, "Form I-9 signature", 120);

  const bankName = str(input.bankName, "Bank name", 80, false);
  const routing = str(input.bankRouting, "Routing number", 9, false);
  const account = str(input.bankAccount, "Account number", 17, false);
  const accountType = input.bankAccountType === "savings" ? "savings" : input.bankAccountType === "checking" ? "checking" : "";
  const bankSubmitted = Boolean(routing || account || bankName);
  if (bankSubmitted) {
    if (input.achAuthorized !== true && input.achAuthorized !== "true") {
      throw new HttpError(400, "Check the direct deposit ACH authorization box, or clear the bank fields to skip direct deposit.");
    }
    if (!/^\d{9}$/.test(routing) || !isValidAbaRouting(routing)) {
      throw new HttpError(400, "Routing number is not valid. Check the 9 digits on your check or bank statement.");
    }
    if (!/^\d{4,17}$/.test(account)) throw new HttpError(400, "Account number must be 4 to 17 digits.");
    if (!accountType) throw new HttpError(400, "Choose checking or savings.");
  }

  return {
    legalFirstName, legalLastName, phone, addressLine1, addressLine2, city, state, postalCode,
    emergencyName, emergencyPhone, emergencyRelation,
    w4Exempt, w4FilingStatus, w4MultipleJobs, w4DependentsAmount, w4OtherIncome, w4Deductions, w4ExtraWithholding,
    i9OtherLastNames, dateOfBirth, citizenship, ssnLast4, workAuthExpires, i9Signature,
    bankSubmitted, bankName, routing, account, accountType,
  };
}

export async function submitSelfOnboarding(
  token: string,
  input: Record<string, unknown>,
  meta: { clientIp?: string } = {},
): Promise<{ ok: true; companyName: string; directDepositSaved: boolean }> {
  const invite = await inviteByToken(token);
  if (!invite) throw new HttpError(404, "This onboarding link is invalid.");
  const status = selfOnboardingInviteStatus({ usedAt: invite.used_at, revokedAt: invite.revoked_at, expiresAt: invite.expires_at });
  if (status === "completed") throw new HttpError(410, "This onboarding link was already used. Ask your employer if you need to change anything.");
  if (status === "revoked") throw new HttpError(410, "This onboarding link was replaced or revoked. Ask your employer for a new link.");
  if (status === "expired") throw new HttpError(410, "This onboarding link has expired. Ask your employer for a new link.");

  const data = validateSelfOnboardingSubmission(input);

  // Claim the single-use token first so two simultaneous submissions cannot both succeed.
  const claimed = await sql<{ id: number }>(
    `update employee_self_onboarding_invites set used_at = now()
     where id = $1 and used_at is null and revoked_at is null and expires_at > now()
     returning id`,
    [invite.id],
  );
  if (!claimed[0]) throw new HttpError(410, "This onboarding link was already used.");

  await ensureOnboardingRecord(invite.company_id, invite.employee_id);

  if (data.bankSubmitted) {
    await sql(
      `update employees
       set first_name = $1, last_name = $2, phone = $3, tax_state = $4,
           bank_routing = $5, bank_account = $6, bank_account_type = $7, bank_last4 = $8,
           ach_authorized_at = now(), ach_authorized_version = $9, ach_authorized_ip = $10, updated_at = now()
       where id = $11 and company_id = $12`,
      [
        data.legalFirstName, data.legalLastName, data.phone, data.state,
        encryptSecret(data.routing), encryptSecret(data.account), data.accountType, secretLast4(data.account),
        ACH_AUTHORIZATION_VERSION, (meta.clientIp ?? "").slice(0, 64),
        invite.employee_id, invite.company_id,
      ],
    );
  } else {
    await sql(
      `update employees set first_name = $1, last_name = $2, phone = $3, tax_state = $4, updated_at = now()
       where id = $5 and company_id = $6`,
      [data.legalFirstName, data.legalLastName, data.phone, data.state, invite.employee_id, invite.company_id],
    );
  }

  await sql(
    `update employee_onboarding
     set phone = $1, address_line1 = $2, address_line2 = $3, city = $4, state = $5, postal_code = $6,
         emergency_name = $7, emergency_phone = $8, emergency_relation = $9,
         w4_filing_status = $10, w4_extra_withholding = $11, w4_multiple_jobs = $12, w4_dependents_amount = $13,
         w4_other_income = $14, w4_deductions = $15, w4_exempt = $16, w4_completed_at = now(),
         i9_legal_first_name = $17, i9_legal_last_name = $18, i9_other_last_names = $19, i9_address = $20,
         i9_date_of_birth = $21, i9_ssn_last4 = $22, i9_citizenship = $23, i9_work_auth_expires = $24,
         i9_attested = true, i9_employee_signature = $25, i9_employee_signed_at = now(), i9_status = 'section_1_complete',
         bank_name = case when $26 then $27 else bank_name end,
         bank_routing_last4 = case when $26 then $28 else bank_routing_last4 end,
         bank_account_last4 = case when $26 then $29 else bank_account_last4 end,
         bank_account_type = case when $26 then $30 else bank_account_type end,
         details_completed_at = now(), onboarding_status = 'pending_verification', updated_at = now()
     where employee_id = $31 and company_id = $32`,
    [
      data.phone, data.addressLine1, data.addressLine2, data.city, data.state, data.postalCode,
      data.emergencyName, data.emergencyPhone, data.emergencyRelation,
      data.w4FilingStatus, data.w4ExtraWithholding, data.w4MultipleJobs, data.w4DependentsAmount,
      data.w4OtherIncome, data.w4Deductions, data.w4Exempt,
      data.legalFirstName, data.legalLastName, data.i9OtherLastNames,
      [data.addressLine1, data.addressLine2, data.city + ", " + data.state + " " + data.postalCode].filter(Boolean).join(", "),
      data.dateOfBirth, data.ssnLast4, data.citizenship, data.workAuthExpires || null,
      data.i9Signature,
      data.bankSubmitted, data.bankName,
      data.routing ? secretLast4(data.routing) : "",
      data.account ? secretLast4(data.account) : "",
      data.accountType,
      invite.employee_id, invite.company_id,
    ],
  );

  await writeAudit({
    companyId: invite.company_id,
    actorSub: "self-onboarding:" + invite.id,
    actorEmail: invite.email,
    action: "employee.self_onboarding_submitted",
    entityType: "employee",
    entityId: invite.employee_id,
    newValues: {
      inviteId: invite.id,
      w4FilingStatus: data.w4FilingStatus,
      w4Exempt: data.w4Exempt,
      i9Citizenship: data.citizenship,
      directDepositSaved: data.bankSubmitted,
      bankAccountLast4: data.account ? secretLast4(data.account) : "",
    },
  });

  return { ok: true, companyName: invite.company_name, directDepositSaved: data.bankSubmitted };
}
