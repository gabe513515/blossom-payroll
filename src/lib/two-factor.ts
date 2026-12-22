import { createHash, randomInt } from "node:crypto";
import { AUTH_EMAIL_UNAVAILABLE, allowAuthPreviewFallback } from "./auth-preview";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "./crypto-secret";
import { sql } from "./db";
import { sendMail, mailConfigured } from "./mail";
import { hashToken, randomToken } from "./session";
import { generateBackupCodes, generateTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { HttpError } from "./validate";

export function readTotpSecret(stored: string): string {
  const value = stored ?? "";
  if (!value) return "";
  if (isEncryptedSecret(value)) return decryptSecret(value);
  return value;
}

export function storeTotpSecret(plain: string): string {
  return encryptSecret(plain);
}

export type TwoFactorState = {
  totpEnabled: boolean;
  emailEnabled: boolean;
  hasBackupCodes: boolean;
};

function codeHash(code: string): string {
  return createHash("sha256").update(code.trim()).digest("base64url");
}

export async function twoFactorState(accountId: number): Promise<TwoFactorState> {
  const rows = await sql<{ totp_enabled: boolean | number; email_2fa_enabled: boolean | number; backup_codes: string }>(
    "select totp_enabled, email_2fa_enabled, backup_codes from password_accounts where id = $1",
    [accountId],
  );
  const row = rows[0];
  return {
    totpEnabled: Boolean(row?.totp_enabled),
    emailEnabled: Boolean(row?.email_2fa_enabled),
    hasBackupCodes: Boolean(row?.backup_codes),
  };
}

export function twoFactorRequired(state: TwoFactorState): boolean {
  return state.totpEnabled || state.emailEnabled;
}

export async function beginTotpEnrollment(accountId: number, email: string): Promise<{ secret: string; url: string }> {
  const secret = generateTotpSecret();
  await sql("update password_accounts set totp_secret = $1 where id = $2", [storeTotpSecret(secret), accountId]);
  return { secret, url: otpauthUrl(email, secret) };
}

export async function confirmTotpEnrollment(accountId: number, code: string): Promise<string[]> {
  const rows = await sql<{ totp_secret: string }>("select totp_secret from password_accounts where id = $1", [accountId]);
  const secret = readTotpSecret(rows[0]?.totp_secret ?? "");
  if (!secret || !verifyTotp(secret, code)) {
    throw new HttpError(400, "That authenticator code is incorrect.");
  }
  if (rows[0]?.totp_secret && !isEncryptedSecret(rows[0].totp_secret)) {
    await sql("update password_accounts set totp_secret = $1 where id = $2", [storeTotpSecret(secret), accountId]);
  }
  const codes = generateBackupCodes();
  await sql(
    "update password_accounts set totp_enabled = true, backup_codes = $1 where id = $2",
    [JSON.stringify(codes.map((item) => codeHash(item))), accountId],
  );
  return codes;
}

export async function enableEmailTwoFactor(accountId: number): Promise<void> {
  await sql("update password_accounts set email_2fa_enabled = true where id = $1", [accountId]);
}

export async function disableTwoFactor(accountId: number): Promise<void> {
  await sql(
    `update password_accounts
     set totp_enabled = false, email_2fa_enabled = false, totp_secret = '', backup_codes = ''
     where id = $1`,
    [accountId],
  );
}

export async function createLoginChallenge(input: {
  accountId: number | null;
  sub: string;
  email: string;
  preferEmail: boolean;
}): Promise<{ challengeId: string; method: "totp" | "email"; previewCode?: string }> {
  const challengeId = randomToken();
  const emailCode = String(randomInt(100000, 999999));
  const method = input.preferEmail ? "email" : "totp";
  await sql(
    `insert into auth_challenges (id, account_id, sub, email, kind, code_hash, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      challengeId,
      input.accountId,
      input.sub,
      input.email,
      method,
      method === "email" ? hashToken(emailCode) : "",
      new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    ],
  );
  let previewCode: string | undefined;
  if (method === "email") {
    const result = await sendMail({
      to: input.email,
      subject: "Your Blossom Payroll sign-in code",
      text: `Your Blossom Payroll verification code is ${emailCode}. It expires in 10 minutes.`,
      html: `<p style="margin:0;font-size:15px;line-height:1.7;color:#10233f;">Your Blossom Payroll verification code is <strong>${emailCode}</strong>. It expires in 10 minutes.</p>`,
    });
    if (result.status !== "sent" || !mailConfigured()) {
      if (allowAuthPreviewFallback()) previewCode = emailCode;
      else throw new HttpError(503, AUTH_EMAIL_UNAVAILABLE);
    }
  }
  return { challengeId, method, previewCode };
}

export async function sendEmailChallenge(challengeId: string, email: string): Promise<{ previewCode?: string }> {
  const emailCode = String(randomInt(100000, 999999));
  await sql(
    `update auth_challenges set kind = 'email', code_hash = $1, expires_at = $2 where id = $3 and consumed_at is null`,
    [hashToken(emailCode), new Date(Date.now() + 10 * 60 * 1000).toISOString(), challengeId],
  );
  const result = await sendMail({
    to: email,
    subject: "Your Blossom Payroll sign-in code",
    text: `Your Blossom Payroll verification code is ${emailCode}. It expires in 10 minutes.`,
    html: `<p style="margin:0;font-size:15px;line-height:1.7;color:#10233f;">Your Blossom Payroll verification code is <strong>${emailCode}</strong>. It expires in 10 minutes.</p>`,
  });
  if (result.status === "sent" && mailConfigured()) return {};
  if (allowAuthPreviewFallback()) return { previewCode: emailCode };
  throw new HttpError(503, AUTH_EMAIL_UNAVAILABLE);
}

export async function verifyLoginChallenge(challengeId: string, code: string): Promise<{ sub: string; email: string }> {
  const rows = await sql<{
    id: string;
    account_id: number | null;
    sub: string;
    email: string;
    kind: string;
    code_hash: string;
    expires_at: string;
    consumed_at: string | null;
  }>("select id, account_id, sub, email, kind, code_hash, expires_at::text as expires_at, consumed_at::text as consumed_at from auth_challenges where id = $1", [
    challengeId,
  ]);
  const challenge = rows[0];
  if (!challenge || challenge.consumed_at || new Date(challenge.expires_at).getTime() <= Date.now()) {
    throw new HttpError(400, "That verification code expired. Sign in again.");
  }
  const trimmed = code.replace(/\s/g, "");
  let ok = false;
  if (challenge.kind === "email") {
    ok = challenge.code_hash === hashToken(trimmed);
  } else if (challenge.account_id) {
    const account = (
      await sql<{ totp_secret: string; backup_codes: string }>(
        "select totp_secret, backup_codes from password_accounts where id = $1",
        [challenge.account_id],
      )
    )[0];
    const secret = readTotpSecret(account?.totp_secret ?? "");
    ok = Boolean(secret && verifyTotp(secret, trimmed));
    if (ok && account?.totp_secret && !isEncryptedSecret(account.totp_secret) && challenge.account_id) {
      await sql("update password_accounts set totp_secret = $1 where id = $2", [storeTotpSecret(secret), challenge.account_id]);
    }
    if (!ok && account?.backup_codes) {
      const hashes = JSON.parse(account.backup_codes) as string[];
      const hashed = codeHash(trimmed);
      const index = hashes.indexOf(hashed);
      if (index >= 0) {
        hashes.splice(index, 1);
        await sql("update password_accounts set backup_codes = $1 where id = $2", [JSON.stringify(hashes), challenge.account_id]);
        ok = true;
      }
    }
  }
  if (!ok) throw new HttpError(401, "That verification code is incorrect.");
  await sql("update auth_challenges set consumed_at = now() where id = $1", [challengeId]);
  return { sub: challenge.sub, email: challenge.email };
}
