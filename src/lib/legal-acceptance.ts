import { sql } from "./db";

export const TERMS_VERSION = "2026-12-27-v5";
export const PRIVACY_VERSION = TERMS_VERSION;
export const LEGAL_REVIEW_NOTE =
  "Admin note: this legal text should be reviewed by counsel before a live commercial launch.";

export async function appendLegalAcceptance(input: {
  userId: string;
  email: string;
  documentType: "terms" | "privacy";
  version: string;
  userAgent?: string;
}): Promise<void> {
  await sql(
    `insert into legal_acceptance_log (user_id, email, document_type, version, user_agent)
     values ($1, $2, $3, $4, $5)`,
    [input.userId, input.email.trim().toLowerCase(), input.documentType, input.version, (input.userAgent ?? "").slice(0, 300)],
  );
}

export async function legalAcceptanceForEmail(email: string) {
  const rows = await sql<{
    document_type: string;
    version: string;
    accepted_at: string;
    user_agent: string;
  }>(
    `select document_type, version, accepted_at::text as accepted_at, user_agent
     from legal_acceptance_log
     where email = $1
     order by id desc`,
    [email.trim().toLowerCase()],
  );
  const latest = (type: string) => rows.find((row) => row.document_type === type) ?? null;
  const terms = latest("terms");
  const privacy = latest("privacy");
  return {
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    terms: terms
      ? { version: terms.version, acceptedAt: terms.accepted_at, current: terms.version === TERMS_VERSION }
      : null,
    privacy: privacy
      ? { version: privacy.version, acceptedAt: privacy.accepted_at, current: privacy.version === PRIVACY_VERSION }
      : null,
    history: rows.map((row) => ({
      documentType: row.document_type,
      version: row.version,
      acceptedAt: row.accepted_at,
      userAgent: row.user_agent,
    })),
  };
}

export async function companyLegalAcceptance(companyId: number) {
  const people = await sql<{ email: string; name: string; role: string }>(
    `select lower(email) as email, trim(first_name || ' ' || last_name) as name, role
     from employees
     where company_id = $1 and email <> ''
     order by last_name, first_name`,
    [companyId],
  );
  const logs = await sql<{
    email: string;
    document_type: string;
    version: string;
    accepted_at: string;
  }>(
    `select email, document_type, version, accepted_at::text as accepted_at
     from legal_acceptance_log
     order by id desc`,
  );
  return people.map((person) => {
    const terms = logs.find((row) => row.email === person.email && row.document_type === "terms");
    const privacy = logs.find((row) => row.email === person.email && row.document_type === "privacy");
    return {
      email: person.email,
      name: person.name,
      role: person.role,
      termsVersion: terms?.version ?? "",
      termsAcceptedAt: terms?.accepted_at ?? null,
      privacyVersion: privacy?.version ?? "",
      privacyAcceptedAt: privacy?.accepted_at ?? null,
      current: terms?.version === TERMS_VERSION && privacy?.version === PRIVACY_VERSION,
    };
  });
}
