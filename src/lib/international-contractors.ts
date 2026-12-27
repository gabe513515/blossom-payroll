import { writeAudit } from "./audit";
import { encryptSecret, last4 } from "./crypto-secret";
import { sql } from "./db";
import { HttpError, optionalString, requiredString } from "./validate";

export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "MXN", "AUD"] as const;
export type PayoutCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const W8_FORM_TYPES = ["W-8BEN", "W-8BEN-E"] as const;
export type W8FormType = (typeof W8_FORM_TYPES)[number];

/** Illustrative reference FX rates to USD (overrideable per invoice for exact bank/treasury rate). */
export const DEFAULT_FX_TO_USD: Record<PayoutCurrency, number> = {
  USD: 1.0,
  EUR: 1.08,
  GBP: 1.27,
  CAD: 0.73,
  MXN: 0.058,
  AUD: 0.65,
};

export type InternationalContractorRecord = {
  id: number;
  companyId: number;
  fullName: string;
  entityName: string;
  email: string;
  countryCode: string;
  taxResidencyCountry: string;
  formType: W8FormType;
  foreignTinMasked: string;
  treatyCountry: string;
  treatyArticle: string;
  withholdingRate: number;
  payoutCurrency: PayoutCurrency;
  swiftBicMasked: string;
  ibanOrAccountMasked: string;
  w8SignedBy: string;
  w8SignedAt: string | null;
  w8ExpiresOn: string | null;
  status: "active" | "inactive";
};

export type InternationalInvoiceRecord = {
  id: number;
  companyId: number;
  contractorId: number;
  contractorName: string;
  invoiceNumber: string;
  description: string;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  currency: PayoutCurrency;
  amountForeign: number;
  fxRateToUsd: number;
  amountUsd: number;
  status: "submitted" | "approved" | "paid" | "rejected";
  submittedAt: string;
  approvedBy: string;
  approvedAt: string | null;
  paidAt: string | null;
};

export function normalizeCurrency(raw: unknown): PayoutCurrency {
  const val = String(raw ?? "USD").trim().toUpperCase() as PayoutCurrency;
  if (!SUPPORTED_CURRENCIES.includes(val)) {
    throw new HttpError(400, `Unsupported currency. Choose one of: ${SUPPORTED_CURRENCIES.join(", ")}.`);
  }
  return val;
}

export function normalizeW8FormType(raw: unknown): W8FormType {
  const val = String(raw ?? "W-8BEN").trim().toUpperCase() as W8FormType;
  if (!W8_FORM_TYPES.includes(val)) {
    throw new HttpError(400, "Form type must be W-8BEN (individual) or W-8BEN-E (entity).");
  }
  return val;
}

export function convertToUsd(amountForeign: number, currency: PayoutCurrency, customFxRate?: number): {
  fxRateToUsd: number;
  amountUsd: number;
} {
  if (!Number.isFinite(amountForeign) || amountForeign <= 0) {
    throw new HttpError(400, "Invoice amount must be greater than zero.");
  }
  const fx =
    customFxRate != null && Number.isFinite(customFxRate) && customFxRate > 0
      ? Math.round(customFxRate * 1_000_000) / 1_000_000
      : DEFAULT_FX_TO_USD[currency];
  const amountUsd = Math.round(amountForeign * fx * 100) / 100;
  return { fxRateToUsd: fx, amountUsd };
}

/** W-8BEN / W-8BEN-E stays valid through Dec 31 of the third full calendar year after signing. */
export function computeW8ExpirationDate(signedIsoDate: string): string {
  const year = Number(signedIsoDate.slice(0, 4));
  const validYear = Number.isFinite(year) && year >= 2020 ? year + 3 : new Date().getUTCFullYear() + 3;
  return `${validYear}-12-31`;
}

function maskLast4(tail: string): string {
  return tail ? `••••${tail}` : "";
}

export async function listInternationalContractors(companyId: number): Promise<InternationalContractorRecord[]> {
  const rows = await sql<{
    id: number;
    company_id: number;
    full_name: string;
    entity_name: string;
    email: string;
    country_code: string;
    tax_residency_country: string;
    form_type: string;
    foreign_tin_last4: string;
    treaty_country: string;
    treaty_article: string;
    withholding_rate: number;
    payout_currency: string;
    swift_bic_last4: string;
    iban_or_account_last4: string;
    w8_signed_by: string;
    w8_signed_at: string | null;
    w8_expires_on: string | null;
    status: string;
  }>(
    `select id, company_id, full_name, entity_name, email, country_code, tax_residency_country,
            form_type, foreign_tin_last4, treaty_country, treaty_article, withholding_rate,
            payout_currency, swift_bic_last4, iban_or_account_last4, w8_signed_by,
            w8_signed_at::text as w8_signed_at, w8_expires_on::text as w8_expires_on, status
     from international_contractors
     where company_id = $1
     order by id desc`,
    [companyId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    companyId: Number(r.company_id),
    fullName: r.full_name,
    entityName: r.entity_name,
    email: r.email,
    countryCode: r.country_code,
    taxResidencyCountry: r.tax_residency_country,
    formType: (r.form_type === "W-8BEN-E" ? "W-8BEN-E" : "W-8BEN") as W8FormType,
    foreignTinMasked: maskLast4(r.foreign_tin_last4),
    treatyCountry: r.treaty_country,
    treatyArticle: r.treaty_article,
    withholdingRate: Number(r.withholding_rate),
    payoutCurrency: SUPPORTED_CURRENCIES.includes(r.payout_currency as PayoutCurrency)
      ? (r.payout_currency as PayoutCurrency)
      : "USD",
    swiftBicMasked: maskLast4(r.swift_bic_last4),
    ibanOrAccountMasked: maskLast4(r.iban_or_account_last4),
    w8SignedBy: r.w8_signed_by,
    w8SignedAt: r.w8_signed_at,
    w8ExpiresOn: r.w8_expires_on,
    status: r.status === "inactive" ? "inactive" : "active",
  }));
}

export async function createInternationalContractor(
  companyId: number,
  body: Record<string, unknown>,
  actor: { sub: string; email: string },
): Promise<InternationalContractorRecord> {
  const fullName = requiredString(body.fullName, "Contractor full name", 120);
  const formType = normalizeW8FormType(body.formType);
  const entityName = optionalString(body.entityName, "Entity name", 140);
  if (formType === "W-8BEN-E" && !entityName) {
    throw new HttpError(400, "Entity legal name is required for W-8BEN-E.");
  }
  const email = optionalString(body.email, "Email", 160).toLowerCase();
  const countryCode = requiredString(body.countryCode, "Country code", 4).toUpperCase();
  if (!/^[A-Z]{2}$/.test(countryCode)) {
    throw new HttpError(400, "Country code must be a 2-letter ISO code (for example CA, GB, MX, DE).");
  }
  if (countryCode === "US") {
    throw new HttpError(400, "US contractors should complete Form W-9 instead of W-8BEN / W-8BEN-E.");
  }
  const taxResidencyCountry = requiredString(body.taxResidencyCountry, "Tax residency country", 80);
  const foreignTin = optionalString(body.foreignTin, "Foreign Tax ID", 40);
  const treatyCountry = optionalString(body.treatyCountry, "Treaty country", 80);
  const treatyArticle = optionalString(body.treatyArticle, "Treaty article", 60);
  const withholdingRateRaw = Number(body.withholdingRate ?? 0);
  if (!Number.isFinite(withholdingRateRaw) || withholdingRateRaw < 0 || withholdingRateRaw > 30) {
    throw new HttpError(400, "Withholding rate must be between 0% and 30%.");
  }
  const payoutCurrency = normalizeCurrency(body.payoutCurrency);
  const swiftBic = optionalString(body.swiftBic, "SWIFT / BIC", 20).toUpperCase().replace(/\s+/g, "");
  const ibanOrAccount = optionalString(body.ibanOrAccount, "IBAN / Account number", 40).replace(/\s+/g, "");
  const w8SignedBy = optionalString(body.w8SignedBy, "W-8 signature name", 120);
  const signedNow = Boolean(w8SignedBy);
  const todayIso = new Date().toISOString().slice(0, 10);
  const expiresOn = signedNow ? computeW8ExpirationDate(todayIso) : null;

  const inserted = await sql<{ id: number }>(
    `insert into international_contractors (
       company_id, full_name, entity_name, email, country_code, tax_residency_country,
       form_type, foreign_tin_encrypted, foreign_tin_last4, treaty_country, treaty_article,
       withholding_rate, payout_currency, swift_bic_encrypted, swift_bic_last4,
       iban_or_account_encrypted, iban_or_account_last4, w8_signed_by, w8_signed_at, w8_expires_on
     ) values (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11,
       $12, $13, $14, $15,
       $16, $17, $18, $19, $20
     ) returning id`,
    [
      companyId,
      fullName,
      entityName,
      email,
      countryCode,
      taxResidencyCountry,
      formType,
      foreignTin ? encryptSecret(foreignTin) : "",
      foreignTin ? last4(foreignTin) : "",
      treatyCountry,
      treatyArticle,
      Math.round(withholdingRateRaw * 100) / 100,
      payoutCurrency,
      swiftBic ? encryptSecret(swiftBic) : "",
      swiftBic ? swiftBic.slice(-4) : "",
      ibanOrAccount ? encryptSecret(ibanOrAccount) : "",
      ibanOrAccount ? ibanOrAccount.slice(-4) : "",
      w8SignedBy,
      signedNow ? new Date().toISOString() : null,
      expiresOn,
    ],
  );

  const id = Number(inserted[0].id);
  await writeAudit({
    companyId,
    actorSub: actor.sub,
    actorEmail: actor.email,
    action: "international_contractor.created",
    entityType: "international_contractor",
    entityId: id,
    newValues: { fullName, formType, countryCode, payoutCurrency, w8Certified: signedNow },
  });

  const all = await listInternationalContractors(companyId);
  return all.find((c) => c.id === id)!;
}

export async function listInternationalInvoices(companyId: number): Promise<{
  invoices: InternationalInvoiceRecord[];
  ledgerSummary: {
    totalSubmittedUsd: number;
    totalApprovedUsd: number;
    totalPaidUsd: number;
    byCurrency: Record<string, { foreignTotal: number; usdTotal: number; count: number }>;
  };
}> {
  const rows = await sql<{
    id: number;
    company_id: number;
    contractor_id: number;
    contractor_name: string;
    invoice_number: string;
    description: string;
    service_period_start: string | null;
    service_period_end: string | null;
    currency: string;
    amount_foreign: number;
    fx_rate_to_usd: number;
    amount_usd: number;
    status: string;
    submitted_at: string;
    approved_by: string;
    approved_at: string | null;
    paid_at: string | null;
  }>(
    `select i.id, i.company_id, i.contractor_id, c.full_name as contractor_name,
            i.invoice_number, i.description,
            i.service_period_start::text as service_period_start,
            i.service_period_end::text as service_period_end,
            i.currency, i.amount_foreign, i.fx_rate_to_usd, i.amount_usd, i.status,
            i.submitted_at::text as submitted_at, i.approved_by,
            i.approved_at::text as approved_at, i.paid_at::text as paid_at
     from international_contractor_invoices i
     join international_contractors c on c.id = i.contractor_id and c.company_id = i.company_id
     where i.company_id = $1
     order by i.id desc`,
    [companyId],
  );

  const invoices: InternationalInvoiceRecord[] = rows.map((r) => ({
    id: Number(r.id),
    companyId: Number(r.company_id),
    contractorId: Number(r.contractor_id),
    contractorName: r.contractor_name,
    invoiceNumber: r.invoice_number,
    description: r.description,
    servicePeriodStart: r.service_period_start,
    servicePeriodEnd: r.service_period_end,
    currency: SUPPORTED_CURRENCIES.includes(r.currency as PayoutCurrency)
      ? (r.currency as PayoutCurrency)
      : "USD",
    amountForeign: Number(r.amount_foreign),
    fxRateToUsd: Number(r.fx_rate_to_usd),
    amountUsd: Number(r.amount_usd),
    status: (["submitted", "approved", "paid", "rejected"].includes(r.status) ? r.status : "submitted") as InternationalInvoiceRecord["status"],
    submittedAt: r.submitted_at,
    approvedBy: r.approved_by,
    approvedAt: r.approved_at,
    paidAt: r.paid_at,
  }));

  let totalSubmittedUsd = 0;
  let totalApprovedUsd = 0;
  let totalPaidUsd = 0;
  const byCurrency: Record<string, { foreignTotal: number; usdTotal: number; count: number }> = {};

  for (const inv of invoices) {
    if (inv.status === "submitted") totalSubmittedUsd += inv.amountUsd;
    if (inv.status === "approved") totalApprovedUsd += inv.amountUsd;
    if (inv.status === "paid") totalPaidUsd += inv.amountUsd;
    if (inv.status !== "rejected") {
      const bucket = byCurrency[inv.currency] ?? { foreignTotal: 0, usdTotal: 0, count: 0 };
      bucket.foreignTotal = Math.round((bucket.foreignTotal + inv.amountForeign) * 100) / 100;
      bucket.usdTotal = Math.round((bucket.usdTotal + inv.amountUsd) * 100) / 100;
      bucket.count += 1;
      byCurrency[inv.currency] = bucket;
    }
  }

  return {
    invoices,
    ledgerSummary: {
      totalSubmittedUsd: Math.round(totalSubmittedUsd * 100) / 100,
      totalApprovedUsd: Math.round(totalApprovedUsd * 100) / 100,
      totalPaidUsd: Math.round(totalPaidUsd * 100) / 100,
      byCurrency,
    },
  };
}

export async function createInternationalInvoice(
  companyId: number,
  body: Record<string, unknown>,
  actor: { sub: string; email: string },
) {
  const contractorId = Number(body.contractorId);
  if (!Number.isInteger(contractorId) || contractorId <= 0) {
    throw new HttpError(400, "Select a valid international contractor.");
  }
  const ownerCheck = await sql<{ id: number; payout_currency: string }>(
    "select id, payout_currency from international_contractors where id = $1 and company_id = $2",
    [contractorId, companyId],
  );
  if (!ownerCheck[0]) {
    throw new HttpError(404, "International contractor was not found in this company.");
  }

  const invoiceNumber = requiredString(body.invoiceNumber, "Invoice number", 60);
  const description = optionalString(body.description, "Description", 300);
  const currency = normalizeCurrency(body.currency ?? ownerCheck[0].payout_currency);
  const amountForeign = Number(body.amountForeign);
  const customFx = body.fxRateToUsd != null && body.fxRateToUsd !== "" ? Number(body.fxRateToUsd) : undefined;
  const { fxRateToUsd, amountUsd } = convertToUsd(amountForeign, currency, customFx);
  const periodStart = optionalString(body.servicePeriodStart, "Service start", 16) || null;
  const periodEnd = optionalString(body.servicePeriodEnd, "Service end", 16) || null;

  const inserted = await sql<{ id: number }>(
    `insert into international_contractor_invoices (
       company_id, contractor_id, invoice_number, description,
       service_period_start, service_period_end, currency,
       amount_foreign, fx_rate_to_usd, amount_usd
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning id`,
    [
      companyId,
      contractorId,
      invoiceNumber,
      description,
      periodStart,
      periodEnd,
      currency,
      Math.round(amountForeign * 100) / 100,
      fxRateToUsd,
      amountUsd,
    ],
  );
  const id = Number(inserted[0].id);
  await writeAudit({
    companyId,
    actorSub: actor.sub,
    actorEmail: actor.email,
    action: "international_invoice.submitted",
    entityType: "international_contractor_invoice",
    entityId: id,
    newValues: { contractorId, invoiceNumber, currency, amountForeign, fxRateToUsd, amountUsd },
  });
  return id;
}

export async function updateInternationalInvoiceStatus(
  companyId: number,
  invoiceId: number,
  nextStatus: "approved" | "paid" | "rejected",
  actor: { sub: string; email: string },
) {
  const existing = await sql<{ id: number; status: string }>(
    "select id, status from international_contractor_invoices where id = $1 and company_id = $2",
    [invoiceId, companyId],
  );
  if (!existing[0]) throw new HttpError(404, "Invoice was not found.");

  if (nextStatus === "approved") {
    await sql(
      "update international_contractor_invoices set status = 'approved', approved_by = $1, approved_at = now() where id = $2 and company_id = $3",
      [actor.email, invoiceId, companyId],
    );
  } else if (nextStatus === "paid") {
    await sql(
      "update international_contractor_invoices set status = 'paid', paid_at = now() where id = $1 and company_id = $2",
      [invoiceId, companyId],
    );
  } else {
    await sql(
      "update international_contractor_invoices set status = 'rejected' where id = $1 and company_id = $2",
      [invoiceId, companyId],
    );
  }

  await writeAudit({
    companyId,
    actorSub: actor.sub,
    actorEmail: actor.email,
    action: `international_invoice.${nextStatus}`,
    entityType: "international_contractor_invoice",
    entityId: invoiceId,
    oldValues: { status: existing[0].status },
    newValues: { status: nextStatus },
  });
}
