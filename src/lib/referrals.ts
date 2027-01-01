import { randomBytes } from "node:crypto";
import { writeAudit } from "./audit";
import { sql } from "./db";
import { SITE_URL } from "./site";

export type ReferralOwnerType = "employer" | "partner";

export type ReferralCodeRecord = {
  id: number;
  code: string;
  url: string;
  ownerType: ReferralOwnerType;
  companyId: number | null;
  ownerSub: string;
  ownerEmail: string;
  label: string;
  createdAt: string;
};

export type ReferralAttributionRecord = {
  id: number;
  code: string;
  referredEmail: string;
  referredCompanyId: number | null;
  status: "signed_up" | "converted";
  creditMonths: number;
  creditStatus: "pending" | "earned" | "applied";
  signedUpAt: string;
  convertedAt: string | null;
};

export type ReferralSummary = {
  code: ReferralCodeRecord;
  totals: {
    referredSignups: number;
    conversions: number;
    earnedFreeMonths: number;
    appliedFreeMonths: number;
    availableFreeMonths: number;
  };
  attributions: ReferralAttributionRecord[];
};

const BASE_REFERRAL_URL = SITE_URL.replace(/\/+$/, "");

export function referralLinkForCode(code: string): string {
  return `${BASE_REFERRAL_URL}/?ref=${encodeURIComponent(code)}`;
}

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

function generateCode(ownerType: ReferralOwnerType, seedLabel: string): string {
  const prefix = ownerType === "partner" ? "cpa" : "ref";
  const slug = seedLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 8);
  const rand = randomBytes(3).toString("hex");
  return [prefix, slug || "blossom", rand].join("-").slice(0, 32);
}

export async function getOrCreateReferralCode(input: {
  ownerType: ReferralOwnerType;
  companyId?: number | null;
  ownerSub: string;
  ownerEmail: string;
  label?: string;
}): Promise<ReferralCodeRecord> {
  const existing =
    input.ownerType === "employer" && input.companyId != null
      ? await sql<{
          id: number;
          code: string;
          owner_type: string;
          company_id: number | null;
          owner_sub: string;
          owner_email: string;
          label: string;
          created_at: string;
        }>(
          `select id, code, owner_type, company_id, owner_sub, owner_email, label, created_at::text as created_at
           from referral_codes
           where owner_type = 'employer' and company_id = $1
           order by id asc
           limit 1`,
          [input.companyId],
        )
      : await sql<{
          id: number;
          code: string;
          owner_type: string;
          company_id: number | null;
          owner_sub: string;
          owner_email: string;
          label: string;
          created_at: string;
        }>(
          `select id, code, owner_type, company_id, owner_sub, owner_email, label, created_at::text as created_at
           from referral_codes
           where owner_type = $1 and owner_sub = $2
           order by id asc
           limit 1`,
          [input.ownerType, input.ownerSub],
        );

  if (existing[0]) {
    const r = existing[0];
    return {
      id: Number(r.id),
      code: r.code,
      url: referralLinkForCode(r.code),
      ownerType: r.owner_type === "partner" ? "partner" : "employer",
      companyId: r.company_id == null ? null : Number(r.company_id),
      ownerSub: r.owner_sub,
      ownerEmail: r.owner_email,
      label: r.label,
      createdAt: String(r.created_at),
    };
  }

  const label = (input.label ?? "").trim().slice(0, 80);
  const code = generateCode(input.ownerType, label || input.ownerEmail.split("@")[0] || "blossom");
  const inserted = await sql<{ id: number; created_at: string }>(
    `insert into referral_codes (code, owner_type, company_id, owner_sub, owner_email, label)
     values ($1, $2, $3, $4, $5, $6)
     returning id, created_at::text as created_at`,
    [code, input.ownerType, input.companyId ?? null, input.ownerSub, input.ownerEmail, label],
  );

  return {
    id: Number(inserted[0].id),
    code,
    url: referralLinkForCode(code),
    ownerType: input.ownerType,
    companyId: input.companyId ?? null,
    ownerSub: input.ownerSub,
    ownerEmail: input.ownerEmail,
    label,
    createdAt: String(inserted[0].created_at),
  };
}

export async function recordReferralSignup(input: {
  code: string;
  referredEmail: string;
  referredSub?: string;
}): Promise<{ attributed: boolean; code?: string }> {
  const code = normalizeReferralCode(input.code);
  const referredEmail = input.referredEmail.trim().toLowerCase();
  if (!code || !referredEmail) return { attributed: false };

  const codeRows = await sql<{ id: number; code: string; owner_email: string; company_id: number | null }>(
    "select id, code, owner_email, company_id from referral_codes where lower(code) = $1",
    [code],
  );
  if (!codeRows[0]) return { attributed: false };

  // Prevent self-referral
  if (codeRows[0].owner_email.trim().toLowerCase() === referredEmail) {
    return { attributed: false };
  }

  const existing = await sql<{ id: number }>(
    "select id from referral_attributions where lower(referred_email) = $1",
    [referredEmail],
  );
  if (existing.length > 0) {
    return { attributed: false };
  }

  await sql(
    `insert into referral_attributions
       (referral_code_id, code, referred_email, referred_sub, status, credit_months, credit_status)
     values ($1, $2, $3, $4, 'signed_up', 0, 'pending')`,
    [codeRows[0].id, codeRows[0].code, referredEmail, input.referredSub ?? ""],
  );

  return { attributed: true, code: codeRows[0].code };
}

export async function markReferralConverted(input: {
  referredEmail?: string;
  referredSub?: string;
  referredCompanyId: number;
  creditMonths?: number;
}): Promise<{ converted: boolean; referralCode?: string; creditMonths?: number }> {
  const email = (input.referredEmail ?? "").trim().toLowerCase();
  const sub = (input.referredSub ?? "").trim();
  if (!email && !sub) return { converted: false };

  const rows = email
    ? await sql<{ id: number; code: string; referral_code_id: number; status: string }>(
        "select id, code, referral_code_id, status from referral_attributions where lower(referred_email) = $1",
        [email],
      )
    : await sql<{ id: number; code: string; referral_code_id: number; status: string }>(
        "select id, code, referral_code_id, status from referral_attributions where referred_sub = $1",
        [sub],
      );

  if (!rows[0]) return { converted: false };
  if (rows[0].status === "converted") {
    return { converted: false, referralCode: rows[0].code };
  }

  const creditMonths = Math.max(1, Math.min(12, Math.floor(input.creditMonths ?? 1)));
  await sql(
    `update referral_attributions
     set status = 'converted',
         referred_company_id = $1,
         credit_months = $2,
         credit_status = 'earned',
         converted_at = now()
     where id = $3`,
    [input.referredCompanyId, creditMonths, rows[0].id],
  );

  const owner = await sql<{ company_id: number | null; owner_sub: string; owner_email: string }>(
    "select company_id, owner_sub, owner_email from referral_codes where id = $1",
    [rows[0].referral_code_id],
  );
  if (owner[0]) {
    await writeAudit({
      companyId: owner[0].company_id,
      actorSub: owner[0].owner_sub,
      actorEmail: owner[0].owner_email,
      action: "referral_converted",
      entityType: "referral_attribution",
      entityId: rows[0].id,
      newValues: {
        code: rows[0].code,
        referredCompanyId: input.referredCompanyId,
        creditMonths,
      },
    }).catch(() => undefined);
  }

  return { converted: true, referralCode: rows[0].code, creditMonths };
}

export async function getReferralSummary(input: {
  ownerType: ReferralOwnerType;
  companyId?: number | null;
  ownerSub: string;
  ownerEmail: string;
  label?: string;
}): Promise<ReferralSummary> {
  const code = await getOrCreateReferralCode(input);
  const rows = await sql<{
    id: number;
    code: string;
    referred_email: string;
    referred_company_id: number | null;
    status: string;
    credit_months: number;
    credit_status: string;
    signed_up_at: string;
    converted_at: string | null;
  }>(
    `select id, code, referred_email, referred_company_id, status, credit_months, credit_status,
            signed_up_at::text as signed_up_at, converted_at::text as converted_at
     from referral_attributions
     where referral_code_id = $1
     order by id desc`,
    [code.id],
  );

  const attributions: ReferralAttributionRecord[] = rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    referredEmail: r.referred_email,
    referredCompanyId: r.referred_company_id == null ? null : Number(r.referred_company_id),
    status: r.status === "converted" ? "converted" : "signed_up",
    creditMonths: Number(r.credit_months ?? 0),
    creditStatus:
      r.credit_status === "applied"
        ? "applied"
        : r.credit_status === "earned"
          ? "earned"
          : "pending",
    signedUpAt: String(r.signed_up_at),
    convertedAt: r.converted_at ? String(r.converted_at) : null,
  }));

  const referredSignups = attributions.length;
  const conversions = attributions.filter((a) => a.status === "converted").length;
  const earnedFreeMonths = attributions
    .filter((a) => a.creditStatus === "earned" || a.creditStatus === "applied")
    .reduce((sum, a) => sum + a.creditMonths, 0);
  const appliedFreeMonths = attributions
    .filter((a) => a.creditStatus === "applied")
    .reduce((sum, a) => sum + a.creditMonths, 0);

  return {
    code,
    totals: {
      referredSignups,
      conversions,
      earnedFreeMonths,
      appliedFreeMonths,
      availableFreeMonths: Math.max(0, earnedFreeMonths - appliedFreeMonths),
    },
    attributions,
  };
}
