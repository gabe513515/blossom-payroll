import { encryptSecret } from "./crypto-secret";
import { sql } from "./db";
import { HttpError } from "./validate";

export const W9_CLASSIFICATIONS = [
  "individual",
  "sole_proprietor",
  "single_member_llc",
  "c_corporation",
  "s_corporation",
  "partnership",
  "trust_estate",
  "llc_c",
  "llc_s",
  "llc_p",
] as const;

export type W9Classification = (typeof W9_CLASSIFICATIONS)[number];

export const W9_CLASSIFICATION_LABELS: Record<W9Classification, string> = {
  individual: "Individual",
  sole_proprietor: "Sole proprietor",
  single_member_llc: "Single-member LLC (disregarded entity)",
  c_corporation: "C corporation",
  s_corporation: "S corporation",
  partnership: "Partnership",
  trust_estate: "Trust or estate",
  llc_c: "LLC taxed as C corporation",
  llc_s: "LLC taxed as S corporation",
  llc_p: "LLC taxed as partnership",
};

export type ContractorW9View = {
  employeeId: number;
  legalName: string;
  businessName: string;
  taxClassification: W9Classification;
  tinType: "ssn" | "ein";
  tinMasked: string;
  addressLine1: string;
  city: string;
  state: string;
  postalCode: string;
  signature: string;
  signedAt: string | null;
};

type W9Row = {
  employee_id: number;
  legal_name: string;
  business_name: string;
  tax_classification: string;
  tin_type: string;
  tin_last4: string;
  address_line1: string;
  city: string;
  state: string;
  postal_code: string;
  signature: string;
  signed_at: string | null;
};

function view(row: W9Row): ContractorW9View {
  const classification = (W9_CLASSIFICATIONS as readonly string[]).includes(row.tax_classification)
    ? (row.tax_classification as W9Classification)
    : "individual";
  return {
    employeeId: row.employee_id,
    legalName: row.legal_name,
    businessName: row.business_name,
    taxClassification: classification,
    tinType: row.tin_type === "ein" ? "ein" : "ssn",
    tinMasked: row.tin_last4 ? "•••-••-" + row.tin_last4 : "",
    addressLine1: row.address_line1,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    signature: row.signature,
    signedAt: row.signed_at,
  };
}

const SELECT = `select employee_id, legal_name, business_name, tax_classification, tin_type, tin_last4,
       address_line1, city, state, postal_code, signature, signed_at::text as signed_at
  from contractor_w9`;

export async function readContractorW9(companyId: number, employeeId: number): Promise<ContractorW9View | null> {
  const rows = await sql<W9Row>(SELECT + " where company_id = $1 and employee_id = $2", [companyId, employeeId]);
  return rows[0] ? view(rows[0]) : null;
}

export async function listContractorW9(companyId: number): Promise<Map<number, ContractorW9View>> {
  const rows = await sql<W9Row>(SELECT + " where company_id = $1", [companyId]);
  return new Map(rows.map((row) => [row.employee_id, view(row)]));
}

function text(value: unknown, label: string, max: number, required = true): string {
  const out = typeof value === "string" ? value.trim() : "";
  if (required && !out) throw new HttpError(400, label + " is required.");
  if (out.length > max) throw new HttpError(400, label + " is too long.");
  return out;
}

export async function saveContractorW9(
  companyId: number,
  employeeId: number,
  body: Record<string, unknown>,
): Promise<ContractorW9View> {
  const employee = (
    await sql<{ worker_type: string | null }>("select worker_type from employees where id = $1 and company_id = $2", [
      employeeId,
      companyId,
    ])
  )[0];
  if (!employee) throw new HttpError(404, "Contractor was not found.");
  if (employee.worker_type !== "1099") throw new HttpError(400, "W-9 forms are only collected for 1099 contractors.");

  const legalName = text(body.legalName, "Legal name", 120);
  const businessName = text(body.businessName, "Business name", 120, false);
  const classification = String(body.taxClassification ?? "individual");
  if (!(W9_CLASSIFICATIONS as readonly string[]).includes(classification)) {
    throw new HttpError(400, "Choose a tax classification.");
  }
  const tinType = body.tinType === "ein" ? "ein" : "ssn";
  const addressLine1 = text(body.addressLine1, "Street address", 160);
  const city = text(body.city, "City", 80);
  const state = text(body.state, "State", 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new HttpError(400, "State must be a two-letter code.");
  const postalCode = text(body.postalCode, "ZIP code", 10);
  if (!/^\d{5}(-\d{4})?$/.test(postalCode)) throw new HttpError(400, "ZIP code must be 5 digits.");
  const signature = text(body.signature, "E-signature", 120);
  if (signature.toLowerCase() !== legalName.toLowerCase()) {
    throw new HttpError(400, "Type your legal name exactly as entered above to sign.");
  }
  if (body.certified !== true) {
    throw new HttpError(400, "Confirm the certification statement before signing.");
  }

  const existing = (
    await sql<{ tin_encrypted: string; tin_last4: string; tin_type: string }>(
      "select tin_encrypted, tin_last4, tin_type from contractor_w9 where employee_id = $1 and company_id = $2",
      [employeeId, companyId],
    )
  )[0];
  const rawTin = typeof body.tin === "string" ? body.tin.replace(/\D/g, "") : "";
  let tinEncrypted = existing?.tin_encrypted ?? "";
  let tinLast4 = existing?.tin_last4 ?? "";
  if (rawTin) {
    if (rawTin.length !== 9) throw new HttpError(400, "TIN must be 9 digits (SSN or EIN).");
    tinEncrypted = encryptSecret(rawTin);
    tinLast4 = rawTin.slice(-4);
  } else if (!tinEncrypted) {
    throw new HttpError(400, "TIN (SSN or EIN) is required.");
  }

  await sql(
    `insert into contractor_w9
       (company_id, employee_id, legal_name, business_name, tax_classification, tin_type, tin_encrypted, tin_last4,
        address_line1, city, state, postal_code, signature, signed_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now(), now())
     on conflict (employee_id) do update set
       legal_name = excluded.legal_name,
       business_name = excluded.business_name,
       tax_classification = excluded.tax_classification,
       tin_type = excluded.tin_type,
       tin_encrypted = excluded.tin_encrypted,
       tin_last4 = excluded.tin_last4,
       address_line1 = excluded.address_line1,
       city = excluded.city,
       state = excluded.state,
       postal_code = excluded.postal_code,
       signature = excluded.signature,
       signed_at = now(),
       updated_at = now()`,
    [
      companyId,
      employeeId,
      legalName,
      businessName,
      classification,
      tinType,
      tinEncrypted,
      tinLast4,
      addressLine1,
      city,
      state,
      postalCode,
      signature,
    ],
  );
  const saved = await readContractorW9(companyId, employeeId);
  if (!saved) throw new HttpError(500, "W-9 could not be saved.");
  return saved;
}
