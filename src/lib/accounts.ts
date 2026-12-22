import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { recordTermsConsent, requireTermsAccepted } from "./consent";
import { sql } from "./db";
import { hashPassword, passwordProblem, verifyPassword } from "./password";
import { randomToken } from "./session";
import { HttpError, emailAddress, requiredString } from "./validate";

export type PasswordAccount = {
  id: number;
  email: string;
  name: string;
  emailVerified: boolean;
  companyConfirmed: boolean;
};

const dummyHash = hashPassword("blossom-dummy-password");

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

function hashesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function generateVerificationCode(): string {
  return String(randomInt(100000, 1000000));
}

export type IssuedVerification = {
  verifyToken: string;
  verifyCode: string;
};

async function emailOpensExistingAccess(email: string): Promise<boolean> {
  const rows = await sql<{ found: number }>(
    `select 1 as found
     where exists (select 1 from employees where lower(email) = $1)
        or exists (select 1 from company_admins where lower(email) = $1)
        or exists (select 1 from company_invites where lower(email) = $1)
        or exists (select 1 from firm_members where lower(email) = $1)
     limit 1`,
    [email],
  );
  return Boolean(rows[0]);
}

export async function issueVerificationToken(accountId: number): Promise<IssuedVerification> {
  const verifyToken = randomToken();
  const verifyCode = generateVerificationCode();
  await sql(
    `update password_accounts
     set verify_token_hash = $1, verify_code_hash = $2, verify_expires_at = now() + interval '2 days'
     where id = $3 and email_verified = false`,
    [tokenHash(verifyToken), tokenHash(verifyCode), accountId],
  );
  return { verifyToken, verifyCode };
}

export async function passwordAccountByEmail(emailValue: string): Promise<(PasswordAccount & { passwordHash: string }) | null> {
  const email = emailAddress(emailValue);
  const rows = await sql<{
    id: number;
    email: string;
    name: string;
    password_hash: string;
    email_verified: boolean;
    company_confirmed: boolean;
  }>("select id, email, name, password_hash, email_verified, company_confirmed from password_accounts where email = $1", [email]);
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    email: rows[0].email,
    name: rows[0].name,
    emailVerified: Boolean(rows[0].email_verified),
    companyConfirmed: Boolean(rows[0].company_confirmed),
    passwordHash: rows[0].password_hash,
  };
}

export async function createPasswordAccount(
  input: Record<string, unknown>,
): Promise<{ account: PasswordAccount; verifyToken: string | null; verifyCode: string | null }> {
  const name = requiredString(input.name, "Name", 80);
  const email = emailAddress(input.email);
  if (typeof input.password !== "string") throw new HttpError(400, "Password is required.");
  const problem = passwordProblem(input.password);
  if (problem) throw new HttpError(400, problem);
  requireTermsAccepted(input.termsAccepted);
  const existing = await passwordAccountByEmail(email);
  if (existing) {
    if (existing.emailVerified) throw new HttpError(409, "An account already exists for that email.");
    const ok = await verifyPassword(input.password, existing.passwordHash);
    if (!ok) {
      throw new HttpError(
        409,
        "This email already has an unconfirmed account. Resend the confirmation email, or sign in with the original password.",
        "unverified_account",
      );
    }
    await recordTermsConsent({ accountId: existing.id, email });
    const issued = await issueVerificationToken(existing.id);
    return {
      account: {
        id: existing.id,
        email: existing.email,
        name: existing.name,
        emailVerified: false,
        companyConfirmed: existing.companyConfirmed,
      },
      verifyToken: issued.verifyToken,
      verifyCode: issued.verifyCode,
    };
  }
  await emailOpensExistingAccess(email);
  const verifyToken = randomToken();
  const verifyCode = generateVerificationCode();
  const inserted = await sql<{ id: number; email: string; name: string; email_verified: boolean; company_confirmed: boolean }>(
    `insert into password_accounts (email, name, password_hash, email_verified, company_confirmed, verify_token_hash, verify_code_hash, verify_expires_at)
     values ($1, $2, $3, false, false, $4, $5, now() + interval '2 days')
     returning id, email, name, email_verified, company_confirmed`,
    [email, name, await hashPassword(input.password), tokenHash(verifyToken), tokenHash(verifyCode)],
  );
  await recordTermsConsent({ accountId: inserted[0].id, email });
  return {
    account: {
      id: inserted[0].id,
      email: inserted[0].email,
      name: inserted[0].name,
      emailVerified: Boolean(inserted[0].email_verified),
      companyConfirmed: Boolean(inserted[0].company_confirmed),
    },
    verifyToken,
    verifyCode,
  };
}

export async function signInPasswordAccount(input: Record<string, unknown>): Promise<PasswordAccount> {
  const email = emailAddress(input.email);
  if (typeof input.password !== "string" || input.password === "") {
    throw new HttpError(400, "Email or password is incorrect.");
  }
  const rows = await sql<{
    id: number;
    email: string;
    name: string;
    password_hash: string;
    email_verified: boolean;
    company_confirmed: boolean;
  }>(
    "select id, email, name, password_hash, email_verified, company_confirmed from password_accounts where email = $1",
    [email],
  );
  const account = rows[0];
  const stored = account?.password_hash ?? (await dummyHash);
  const ok = await verifyPassword(input.password, stored);
  if (!account || !ok) throw new HttpError(401, "Email or password is incorrect.");
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    emailVerified: Boolean(account.email_verified),
    companyConfirmed: Boolean(account.company_confirmed),
  };
}

async function markPasswordAccountVerified(accountId: number): Promise<void> {
  await sql(
    `update password_accounts
     set email_verified = true, company_confirmed = true, verify_code_hash = null
     where id = $1`,
    [accountId],
  );
}

function verifiedAccount(row: { id: number; email: string; name: string }): PasswordAccount {
  return { id: row.id, email: row.email, name: row.name, emailVerified: true, companyConfirmed: true };
}

export async function passwordAccountByVerifyToken(token: string): Promise<(PasswordAccount & { expired: boolean }) | null> {
  if (!token) return null;
  const rows = await sql<{
    id: number;
    email: string;
    name: string;
    email_verified: boolean;
    company_confirmed: boolean;
    expired: boolean | number;
  }>(
    `select id, email, name, email_verified, company_confirmed,
            case when verify_expires_at is null or verify_expires_at <= now() then true else false end as expired
     from password_accounts
     where verify_token_hash = $1`,
    [tokenHash(token)],
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    email: rows[0].email,
    name: rows[0].name,
    emailVerified: Boolean(rows[0].email_verified) || Boolean(rows[0].company_confirmed),
    companyConfirmed: Boolean(rows[0].company_confirmed),
    expired: Boolean(rows[0].expired),
  };
}

export async function verifyPasswordAccount(token: string): Promise<PasswordAccount> {
  if (!token) throw new HttpError(400, "That confirmation link is invalid.");
  const account = await passwordAccountByVerifyToken(token);
  if (!account) throw new HttpError(400, "That confirmation link is invalid or expired.");
  if (account.emailVerified) return verifiedAccount(account);
  if (account.expired) throw new HttpError(400, "That confirmation link is invalid or expired.");
  await markPasswordAccountVerified(account.id);
  return verifiedAccount(account);
}

export async function verifyPasswordAccountByCode(emailValue: string, codeValue: string): Promise<PasswordAccount> {
  const email = emailAddress(emailValue);
  const code = typeof codeValue === "string" ? codeValue.trim() : "";
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit confirmation code from your email.");
  const rows = await sql<{
    id: number;
    email: string;
    name: string;
    email_verified: boolean;
    company_confirmed: boolean;
    verify_code_hash: string | null;
    expired: boolean | number;
  }>(
    `select id, email, name, email_verified, company_confirmed, verify_code_hash,
            case when verify_expires_at is null or verify_expires_at <= now() then true else false end as expired
     from password_accounts
     where email = $1`,
    [email],
  );
  const account = rows[0];
  if (account && (Boolean(account.email_verified) || Boolean(account.company_confirmed))) {
    return verifiedAccount(account);
  }
  if (!account?.verify_code_hash || Boolean(account.expired) || !hashesMatch(account.verify_code_hash, tokenHash(code))) {
    throw new HttpError(400, "That confirmation code is invalid or expired.");
  }
  await markPasswordAccountVerified(account.id);
  return verifiedAccount(account);
}

export async function discardUnconfirmedPasswordAccounts(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  await sql(
    `delete from password_accounts
     where email = $1
       and company_confirmed = false
       and not exists (
         select 1 from company_admins a
         where a.sub = 'password:' || password_accounts.id::text
       )`,
    [normalized],
  );
}

export async function createOnboardingPasswordAccount(input: {
  email: string;
  name: string;
  password: string;
  termsAccepted?: unknown;
}): Promise<PasswordAccount> {
  const email = emailAddress(input.email);
  const name = requiredString(input.name, "Name", 80);
  const problem = passwordProblem(input.password);
  if (problem) throw new HttpError(400, problem);
  requireTermsAccepted(input.termsAccepted);
  const existing = await sql<{
    id: number;
    email: string;
    name: string;
    password_hash: string;
    email_verified: boolean;
    company_confirmed: boolean;
  }>("select id, email, name, password_hash, email_verified, company_confirmed from password_accounts where email = $1", [email]);
  if (existing[0]) {
    const ok = await verifyPassword(input.password, existing[0].password_hash);
    if (!ok) throw new HttpError(401, "That email already has an account. Enter the existing password to continue.");
    await sql(
      `update password_accounts
       set email_verified = true, company_confirmed = true, verify_token_hash = null, verify_code_hash = null, verify_expires_at = null
       where id = $1`,
      [existing[0].id],
    );
    await recordTermsConsent({ accountId: existing[0].id, email });
    return {
      id: existing[0].id,
      email: existing[0].email,
      name: existing[0].name,
      emailVerified: true,
      companyConfirmed: true,
    };
  }
  const inserted = await sql<{ id: number; email: string; name: string }>(
    `insert into password_accounts (email, name, password_hash, email_verified, company_confirmed, verify_token_hash, verify_expires_at)
     values ($1, $2, $3, true, true, null, null)
     returning id, email, name`,
    [email, name, await hashPassword(input.password)],
  );
  await recordTermsConsent({ accountId: inserted[0].id, email });
  return {
    id: inserted[0].id,
    email: inserted[0].email,
    name: inserted[0].name,
    emailVerified: true,
    companyConfirmed: true,
  };
}

export async function requestPasswordReset(emailValue: string): Promise<{ token: string | null; email: string }> {
  const email = emailAddress(emailValue);
  const rows = await sql<{ id: number }>("select id from password_accounts where email = $1", [email]);
  if (!rows[0]) return { token: null, email };
  const token = randomToken();
  await sql(
    `insert into password_reset_tokens (account_id, token_hash, expires_at)
     values ($1, $2, now() + interval '2 hours')`,
    [rows[0].id, tokenHash(token)],
  );
  return { token, email };
}

export async function resetPasswordWithToken(token: string, password: string): Promise<PasswordAccount> {
  if (!token) throw new HttpError(400, "That reset link is invalid.");
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
  const rows = await sql<{ id: number; account_id: number }>(
    `select id, account_id from password_reset_tokens
     where token_hash = $1 and used_at is null and expires_at > now()`,
    [tokenHash(token)],
  );
  if (!rows[0]) throw new HttpError(400, "That reset link is invalid or expired.");
  await sql("update password_accounts set password_hash = $1, session_version = session_version + 1 where id = $2", [
    await hashPassword(password),
    rows[0].account_id,
  ]);
  await sql("update password_reset_tokens set used_at = now() where id = $1", [rows[0].id]);
  const account = await passwordAccountForSub(`password:${rows[0].account_id}`);
  if (!account) throw new HttpError(400, "That reset link is invalid or expired.");
  return account;
}

export async function passwordAccountForSub(sub: string): Promise<PasswordAccount | null> {
  if (!sub.startsWith("password:")) return null;
  const id = Number(sub.slice("password:".length));
  if (!Number.isInteger(id) || id <= 0) return null;
  const rows = await sql<{ id: number; email: string; name: string; email_verified: boolean; company_confirmed: boolean }>(
    "select id, email, name, email_verified, company_confirmed from password_accounts where id = $1",
    [id],
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    email: rows[0].email,
    name: rows[0].name,
    emailVerified: Boolean(rows[0].email_verified),
    companyConfirmed: Boolean(rows[0].company_confirmed),
  };
}

export async function pendingPasswordAccounts(companyId: number, includeFirm: boolean): Promise<Array<{ email: string; name: string }>> {
  return sql<{ email: string; name: string }>(
    `select p.email, p.name
     from password_accounts p
     where p.company_confirmed = false
       and (
         exists (select 1 from employees e where e.company_id = $1 and lower(e.email) = p.email)
         or exists (select 1 from company_admins a where a.company_id = $1 and lower(a.email) = p.email)
         or exists (select 1 from company_invites i where i.company_id = $1 and lower(i.email) = p.email)
         or ($2 and exists (select 1 from firm_members f where lower(f.email) = p.email))
       )
     order by p.email`,
    [companyId, includeFirm],
  );
}

export async function confirmCompanyPasswordAccount(companyId: number, email: string, includeFirm: boolean): Promise<void> {
  const normalized = emailAddress(email);
  const allowed = await sql<{ found: number }>(
    `select 1 as found
     where exists (select 1 from employees where company_id = $1 and lower(email) = $2)
        or exists (select 1 from company_admins where company_id = $1 and lower(email) = $2)
        or exists (select 1 from company_invites where company_id = $1 and lower(email) = $2)
        or ($3 and exists (select 1 from firm_members where lower(email) = $2))
     limit 1`,
    [companyId, normalized, includeFirm],
  );
  if (!allowed[0]) throw new HttpError(404, "That email is not on this company's records.");
  const updated = await sql<{ id: number }>(
    `update password_accounts
     set email_verified = true, company_confirmed = true, verify_token_hash = null, verify_code_hash = null, verify_expires_at = null
     where email = $1
     returning id`,
    [normalized],
  );
  if (!updated[0]) throw new HttpError(404, "No password account is waiting for that email.");
}

export function accountSub(account: PasswordAccount): string {
  return `password:${account.id}`;
}
