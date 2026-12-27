import { sql } from "./db";
import { appendLegalAcceptance, PRIVACY_VERSION, TERMS_VERSION } from "./legal-acceptance";
import { HttpError } from "./validate";

export { TERMS_VERSION };

export function termsAccepted(value: unknown): boolean {
  return value === true || value === "true" || value === "on" || value === 1;
}

export function requireTermsAccepted(value: unknown): void {
  if (!termsAccepted(value)) {
    throw new HttpError(400, "Agree to the Terms of Service and Privacy Policy to continue.");
  }
}

export async function recordTermsConsent(input: {
  accountId?: number | null;
  email: string;
  userId?: string;
  userAgent?: string;
}): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (input.accountId) {
    await sql(
      `update password_accounts
       set terms_accepted_at = now(), terms_version = $1
       where id = $2`,
      [TERMS_VERSION, input.accountId],
    );
  }
  if (!email) return;
  await sql(
    `insert into user_consents (email, terms_accepted_at, terms_version, updated_at)
     values ($1, now(), $2, now())
     on conflict (email) do update
       set terms_accepted_at = now(), terms_version = $2, updated_at = now()`,
    [email, TERMS_VERSION],
  );
  const userId = input.userId || (input.accountId ? `password:${input.accountId}` : email);
  await appendLegalAcceptance({
    userId,
    email,
    documentType: "terms",
    version: TERMS_VERSION,
    userAgent: input.userAgent,
  });
  await appendLegalAcceptance({
    userId,
    email,
    documentType: "privacy",
    version: PRIVACY_VERSION,
    userAgent: input.userAgent,
  });
}

export async function termsConsentForEmail(email: string): Promise<{ acceptedAt: string | null; version: string }> {
  const rows = await sql<{ terms_accepted_at: string | null; terms_version: string }>(
    "select terms_accepted_at::text as terms_accepted_at, terms_version from user_consents where email = $1",
    [email.trim().toLowerCase()],
  );
  return { acceptedAt: rows[0]?.terms_accepted_at ?? null, version: rows[0]?.terms_version ?? "" };
}
