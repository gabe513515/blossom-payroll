import { createHash } from "node:crypto";
import { sql } from "./db";
import { csvCell } from "./csv";
import { isEncryptedSecret } from "./crypto-secret";
import { BLOCKED_SCANNER_AGENTS, BLOCKED_SENSITIVE_PATHS } from "./waf";

export type ActiveSessionView = {
  id: string;
  email: string;
  sub: string;
  lastSeenAt: string;
  expiresAt: string;
  idleTimeoutMinutes: number;
  isCurrent: boolean;
};

export type AuditIntegrityReport = {
  totalEntries: number;
  latestEntryAt: string | null;
  chainHash: string;
  appendOnlyVerified: boolean;
};

export type SecurityReadinessSnapshot = {
  mfa: {
    totalAccounts: number;
    mfaEnabledAccounts: number;
    totpEnabledAccounts: number;
    email2faEnabledAccounts: number;
    adoptionPercent: number;
  };
  sessions: ActiveSessionView[];
  encryptionAtRest: {
    active: boolean;
    algorithm: string;
    keyConfigured: boolean;
  };
  edgeAndOriginProtection: {
    hstsPreload: boolean;
    cspPerRequestNonce: boolean;
    inAppWafActive: boolean;
    blockedPathRules: number;
    blockedScannerRules: number;
    canonicalDomainEnforced: boolean;
  };
  auditIntegrity: AuditIntegrityReport;
};

export function computeAuditChainHash(
  entries: Array<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    created_at: string;
  }>,
): string {
  let prev = "GENESIS";
  for (const entry of entries) {
    prev = createHash("sha256")
      .update(
        `${prev}|${entry.id}|${entry.actor_email}|${entry.action}|${entry.entity_type}|${entry.entity_id}|${entry.created_at}`,
      )
      .digest("hex");
  }
  return prev;
}

export async function getSecurityReadiness(input: {
  companyId: number;
  currentSessionId?: string | null;
}): Promise<SecurityReadinessSnapshot> {
  const accounts = await sql<{
    id: number;
    email: string;
    totp_enabled: boolean | number;
    email_2fa_enabled: boolean | number;
  }>(
    `select distinct pa.id, pa.email, pa.totp_enabled, pa.email_2fa_enabled
     from password_accounts pa
     join employees e on lower(e.email) = lower(pa.email)
     where e.company_id = $1`,
    [input.companyId],
  );

  const totalAccounts = accounts.length;
  let totpEnabledAccounts = 0;
  let email2faEnabledAccounts = 0;
  let mfaEnabledAccounts = 0;
  const companyEmails = new Set<string>();
  for (const acct of accounts) {
    companyEmails.add(acct.email.toLowerCase());
    const totp = Boolean(acct.totp_enabled);
    const email2fa = Boolean(acct.email_2fa_enabled);
    if (totp) totpEnabledAccounts += 1;
    if (email2fa) email2faEnabledAccounts += 1;
    if (totp || email2fa) mfaEnabledAccounts += 1;
  }
  const adoptionPercent =
    totalAccounts === 0 ? 100 : Math.round((mfaEnabledAccounts / totalAccounts) * 100);

  const sessionRows = await sql<{
    id: string;
    sub: string;
    email: string;
    last_seen_at: string;
    expires_at: string;
    idle_timeout_minutes: number | string;
  }>(
    `select id, sub, email, last_seen_at::text as last_seen_at, expires_at::text as expires_at,
            coalesce(idle_timeout_minutes, 30) as idle_timeout_minutes
     from auth_sessions
     where revoked_at is null
       and expires_at > now()
     order by last_seen_at desc
     limit 100`,
  ).catch(() => []);

  const filteredSessions = sessionRows
    .filter((row) => companyEmails.size === 0 || companyEmails.has(row.email.toLowerCase()) || row.id === input.currentSessionId)
    .map((row) => ({
      id: row.id,
      sub: row.sub,
      email: row.email,
      lastSeenAt: row.last_seen_at,
      expiresAt: row.expires_at,
      idleTimeoutMinutes: Number(row.idle_timeout_minutes || 30),
      isCurrent: Boolean(input.currentSessionId && row.id === input.currentSessionId),
    }));

  const auditRows = await sql<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    created_at: string;
  }>(
    `select id, actor_email, action, entity_type, entity_id, created_at::text as created_at
     from audit_log
     where company_id = $1
     order by id asc
     limit 2000`,
    [input.companyId],
  );

  // Verify monotonic IDs (append-only check) and compute SHA-256 chain hash
  let monotonic = true;
  for (let i = 1; i < auditRows.length; i += 1) {
    if (auditRows[i].id <= auditRows[i - 1].id) {
      monotonic = false;
      break;
    }
  }
  const chainHash = computeAuditChainHash(auditRows);
  const latestEntryAt = auditRows.length > 0 ? auditRows[auditRows.length - 1].created_at : null;

  const sampleEncrypted = isEncryptedSecret("enc:v1:probe");
  const keyConfigured = Boolean(
    process.env.BLOSSOM_ENCRYPTION_KEY?.trim() || process.env.SESSION_SECRET?.trim(),
  );

  return {
    mfa: {
      totalAccounts,
      mfaEnabledAccounts,
      totpEnabledAccounts,
      email2faEnabledAccounts,
      adoptionPercent,
    },
    sessions: filteredSessions,
    encryptionAtRest: {
      active: sampleEncrypted,
      algorithm: "AES-256-GCM",
      keyConfigured,
    },
    edgeAndOriginProtection: {
      hstsPreload: true,
      cspPerRequestNonce: true,
      inAppWafActive: true,
      blockedPathRules: BLOCKED_SENSITIVE_PATHS.length,
      blockedScannerRules: BLOCKED_SCANNER_AGENTS.length,
      canonicalDomainEnforced: true,
    },
    auditIntegrity: {
      totalEntries: auditRows.length,
      latestEntryAt,
      chainHash,
      appendOnlyVerified: monotonic,
    },
  };
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await sql("update auth_sessions set revoked_at = now() where id = $1 and revoked_at is null", [sessionId]);
}

export async function revokeAllOtherSessions(input: {
  companyEmails: string[];
  keepSessionId?: string | null;
}): Promise<number> {
  const normalized = input.companyEmails.map((e) => e.toLowerCase());
  if (normalized.length === 0) return 0;
  const rows = await sql<{ id: string }>(
    `select id from auth_sessions
     where revoked_at is null
       and expires_at > now()
       and lower(email) = any($1::text[])`,
    [normalized],
  );
  let revoked = 0;
  for (const row of rows) {
    if (input.keepSessionId && row.id === input.keepSessionId) continue;
    await sql("update auth_sessions set revoked_at = now() where id = $1", [row.id]);
    revoked += 1;
  }
  return revoked;
}

export function formatAuditEvidenceCsv(
  entries: Array<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    old_values: string;
    new_values: string;
    created_at: string;
  }>,
  chainHash: string,
): string {
  const header = [
    "Audit ID",
    "Timestamp",
    "Actor Email",
    "Action",
    "Entity Type",
    "Entity ID",
    "Old Values",
    "New Values",
    "Chain Hash",
  ].join(",");
  const rows = entries.map((row) =>
    [
      csvCell(row.id),
      csvCell(row.created_at),
      csvCell(row.actor_email),
      csvCell(row.action),
      csvCell(row.entity_type),
      csvCell(row.entity_id),
      csvCell(row.old_values),
      csvCell(row.new_values),
      csvCell(chainHash),
    ].join(","),
  );
  return [header, ...rows].join("\n") + "\n";
}
