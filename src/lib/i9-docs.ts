import { decryptDocumentPayload, encryptDocumentPayload } from "./crypto-secret";
import { sql } from "./db";
import { detectDocumentType } from "./storage";
import { HttpError } from "./validate";

export const MAX_I9_PDF_BYTES = 10 * 1024 * 1024;

export type I9OfficialFile = {
  filename: string;
  mime: string;
  bytes: Buffer;
  uploadedAt: string | null;
};

export function validateI9OfficialUpload(bytes: Buffer, declared: string, filename: string): { mime: string; filename: string } {
  if (bytes.length <= 0) throw new HttpError(400, "Choose a PDF, PNG, or JPG of the official signed Form I-9.");
  if (bytes.length > MAX_I9_PDF_BYTES) throw new HttpError(400, "Official Form I-9 files must be 10 MB or smaller.");
  const detected = detectDocumentType(bytes, declared || filename);
  if (!detected || (detected.mime !== "application/pdf" && detected.mime !== "image/png" && detected.mime !== "image/jpeg")) {
    throw new HttpError(400, "Upload the official signed Form I-9 as a PDF, PNG, or JPG.");
  }
  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 120) || `form-i9.${detected.ext}`;
  return { mime: detected.mime, filename: safe };
}

export async function saveI9OfficialPdf(input: {
  companyId: number;
  employeeId: number;
  filename: string;
  declaredType: string;
  bytes: Buffer;
}): Promise<{ filename: string; mime: string; uploaded: true }> {
  const valid = validateI9OfficialUpload(input.bytes, input.declaredType, input.filename);
  await sql(
    `update employee_onboarding
     set i9_official_pdf_filename = $1,
         i9_official_pdf_mime = $2,
         i9_official_pdf_data = $3,
         i9_official_pdf_byte_size = $4,
         i9_official_pdf_uploaded_at = now(),
         updated_at = now()
     where company_id = $5 and employee_id = $6`,
    [valid.filename, valid.mime, encryptDocumentPayload(input.bytes.toString("base64")), input.bytes.length, input.companyId, input.employeeId],
  );
  return { filename: valid.filename, mime: valid.mime, uploaded: true };
}

export async function loadI9OfficialPdf(companyId: number, employeeId: number): Promise<I9OfficialFile | null> {
  const rows = await sql<{
    i9_official_pdf_filename: string;
    i9_official_pdf_mime: string;
    i9_official_pdf_data: string;
    i9_official_pdf_uploaded_at: string | null;
  }>(
    `select i9_official_pdf_filename, i9_official_pdf_mime, i9_official_pdf_data,
            i9_official_pdf_uploaded_at::text as i9_official_pdf_uploaded_at
     from employee_onboarding
     where company_id = $1 and employee_id = $2`,
    [companyId, employeeId],
  );
  const row = rows[0];
  if (!row?.i9_official_pdf_data) return null;
  return {
    filename: row.i9_official_pdf_filename || "form-i9.pdf",
    mime: row.i9_official_pdf_mime || "application/pdf",
    bytes: Buffer.from(decryptDocumentPayload(row.i9_official_pdf_data), "base64"),
    uploadedAt: row.i9_official_pdf_uploaded_at,
  };
}

export async function i9OfficialPdfStatus(companyId: number, employeeId: number): Promise<{ uploaded: boolean; filename: string; uploadedAt: string | null }> {
  const rows = await sql<{
    i9_official_pdf_filename: string;
    i9_official_pdf_uploaded_at: string | null;
    i9_official_pdf_byte_size: number | string;
  }>(
    `select i9_official_pdf_filename, i9_official_pdf_uploaded_at::text as i9_official_pdf_uploaded_at, i9_official_pdf_byte_size
     from employee_onboarding
     where company_id = $1 and employee_id = $2`,
    [companyId, employeeId],
  );
  const row = rows[0];
  const uploaded = Boolean(row && Number(row.i9_official_pdf_byte_size) > 0 && row.i9_official_pdf_filename);
  return {
    uploaded,
    filename: uploaded ? row!.i9_official_pdf_filename : "",
    uploadedAt: uploaded ? row!.i9_official_pdf_uploaded_at : null,
  };
}
