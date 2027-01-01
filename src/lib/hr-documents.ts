import { createHash } from "node:crypto";
import { writeAudit } from "./audit";
import { sql } from "./db";
import { HttpError, optionalString, requiredString } from "./validate";

export type HrDocType = "offer_letter" | "handbook";
export type HrDocStatus = "pending" | "signed";

export type HrDocumentAcknowledgement = {
  id: number;
  companyId: number;
  employeeId: number;
  employeeName: string;
  employeeEmail: string;
  docType: HrDocType;
  title: string;
  body: string;
  sourceId: number | null;
  status: HrDocStatus;
  sentByEmail: string;
  sentAt: string;
  signedName: string;
  signedAt: string | null;
  signerIp: string;
  signerUserAgent: string;
  signatureHash: string;
};

type RawRow = {
  id: number;
  company_id: number;
  employee_id: number;
  employee_name: string;
  employee_email: string;
  doc_type: string;
  title: string;
  body: string;
  source_id: number | null;
  status: string;
  sent_by_email: string;
  sent_at: string;
  signed_name: string;
  signed_at: string | null;
  signer_ip: string;
  signer_user_agent: string;
  signature_hash: string;
};

function mapRow(row: RawRow): HrDocumentAcknowledgement {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    employeeId: Number(row.employee_id),
    employeeName: row.employee_name,
    employeeEmail: row.employee_email,
    docType: row.doc_type === "offer_letter" ? "offer_letter" : "handbook",
    title: row.title,
    body: row.body,
    sourceId: row.source_id == null ? null : Number(row.source_id),
    status: row.status === "signed" ? "signed" : "pending",
    sentByEmail: row.sent_by_email,
    sentAt: String(row.sent_at),
    signedName: row.signed_name ?? "",
    signedAt: row.signed_at ? String(row.signed_at) : null,
    signerIp: row.signer_ip ?? "",
    signerUserAgent: row.signer_user_agent ?? "",
    signatureHash: row.signature_hash ?? "",
  };
}

export function extractRequestAuditMeta(request: Request): { ip: string; userAgent: string } {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const realIp = request.headers.get("x-real-ip")?.trim() ?? "";
  const cfIp = request.headers.get("cf-connecting-ip")?.trim() ?? "";
  const ip = (cfIp || forwarded || realIp || "unknown").slice(0, 120);
  const userAgent = (request.headers.get("user-agent")?.trim() || "unknown").slice(0, 300);
  return { ip, userAgent };
}

export async function listHrDocuments(input: {
  companyId: number;
  employeeId?: number;
}): Promise<HrDocumentAcknowledgement[]> {
  const rows =
    input.employeeId != null
      ? await sql<RawRow>(
          `select d.id, d.company_id, d.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
                  d.doc_type, d.title, d.body, d.source_id, d.status, d.sent_by_email,
                  d.sent_at::text as sent_at, d.signed_name, d.signed_at::text as signed_at,
                  d.signer_ip, d.signer_user_agent, d.signature_hash
           from hr_document_acknowledgements d
           join employees e on e.id = d.employee_id
           where d.company_id = $1 and d.employee_id = $2
           order by d.id desc`,
          [input.companyId, input.employeeId],
        )
      : await sql<RawRow>(
          `select d.id, d.company_id, d.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
                  d.doc_type, d.title, d.body, d.source_id, d.status, d.sent_by_email,
                  d.sent_at::text as sent_at, d.signed_name, d.signed_at::text as signed_at,
                  d.signer_ip, d.signer_user_agent, d.signature_hash
           from hr_document_acknowledgements d
           join employees e on e.id = d.employee_id
           where d.company_id = $1
           order by d.id desc`,
          [input.companyId],
        );
  return rows.map(mapRow);
}

export async function getHrDocument(
  companyId: number,
  docId: number,
): Promise<HrDocumentAcknowledgement | null> {
  const rows = await sql<RawRow>(
    `select d.id, d.company_id, d.employee_id, (e.first_name || ' ' || e.last_name) as employee_name, e.email as employee_email,
            d.doc_type, d.title, d.body, d.source_id, d.status, d.sent_by_email,
            d.sent_at::text as sent_at, d.signed_name, d.signed_at::text as signed_at,
            d.signer_ip, d.signer_user_agent, d.signature_hash
     from hr_document_acknowledgements d
     join employees e on e.id = d.employee_id
     where d.company_id = $1 and d.id = $2`,
    [companyId, docId],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function sendHrDocument(input: {
  companyId: number;
  employeeId: number;
  docType: HrDocType;
  title: string;
  body: string;
  sourceId?: number | null;
  actorSub: string;
  actorEmail: string;
}): Promise<HrDocumentAcknowledgement> {
  if (input.docType !== "offer_letter" && input.docType !== "handbook") {
    throw new HttpError(400, "Document type must be offer_letter or handbook.");
  }
  const title = requiredString(input.title, "Title", 160);
  const body = requiredString(input.body, "Document body", 20000);

  // Strict tenant isolation: ensure employee belongs to this company.
  const emp = await sql<{ id: number; name: string }>(
    "select id, (first_name || ' ' || last_name) as name from employees where id = $1 and company_id = $2",
    [input.employeeId, input.companyId],
  );
  if (!emp[0]) {
    throw new HttpError(404, "Employee was not found in this company.");
  }

  const inserted = await sql<{ id: number }>(
    `insert into hr_document_acknowledgements
       (company_id, employee_id, doc_type, title, body, source_id, status, sent_by_sub, sent_by_email)
     values ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)
     returning id`,
    [
      input.companyId,
      input.employeeId,
      input.docType,
      title,
      body,
      input.sourceId ?? null,
      input.actorSub,
      input.actorEmail,
    ],
  );
  const id = Number(inserted[0].id);

  // Notify employee in-app inbox
  await sql(
    `insert into employee_alerts (company_id, employee_id, from_name, subject, alert_type, detail)
     values ($1, $2, $3, $4, 'Document', $5)`,
    [
      input.companyId,
      input.employeeId,
      input.actorEmail || "HR",
      input.docType === "offer_letter" ? `Offer Letter Ready to Sign: ${title}` : `Handbook Acknowledgement Needed: ${title}`,
      `Open My HR to review and e-sign "${title}".`,
    ],
  );

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "hr_document_sent",
    entityType: "hr_document_acknowledgement",
    entityId: id,
    newValues: { employeeId: input.employeeId, docType: input.docType, title },
  });

  const doc = await getHrDocument(input.companyId, id);
  if (!doc) throw new HttpError(500, "Failed to load created document.");
  return doc;
}

export async function signHrDocument(input: {
  companyId: number;
  docId: number;
  employeeId: number;
  signedName: string;
  actorSub: string;
  actorEmail: string;
  ip: string;
  userAgent: string;
}): Promise<HrDocumentAcknowledgement> {
  const signedName = requiredString(input.signedName, "Typed signature", 120);
  const existing = await getHrDocument(input.companyId, input.docId);
  if (!existing) {
    throw new HttpError(404, "Document was not found.");
  }
  if (existing.employeeId !== input.employeeId) {
    throw new HttpError(403, "Only the assigned employee may sign this document.");
  }
  if (existing.status === "signed") {
    throw new HttpError(409, "This document has already been signed.");
  }

  const signedAtIso = new Date().toISOString();
  const ip = optionalString(input.ip, "IP address", 120) || "unknown";
  const userAgent = optionalString(input.userAgent, "User agent", 300) || "unknown";
  const signatureHash = createHash("sha256")
    .update(
      [
        existing.companyId,
        existing.id,
        existing.employeeId,
        existing.docType,
        existing.title,
        existing.body,
        signedName,
        signedAtIso,
        ip,
        userAgent,
      ].join("|"),
    )
    .digest("hex");

  await sql(
    `update hr_document_acknowledgements
     set status = 'signed',
         signed_name = $1,
         signed_at = $2,
         signer_ip = $3,
         signer_user_agent = $4,
         signature_hash = $5
     where id = $6 and company_id = $7 and employee_id = $8`,
    [signedName, signedAtIso, ip, userAgent, signatureHash, existing.id, input.companyId, input.employeeId],
  );

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: "hr_document_signed",
    entityType: "hr_document_acknowledgement",
    entityId: existing.id,
    oldValues: { status: "pending" },
    newValues: {
      status: "signed",
      docType: existing.docType,
      title: existing.title,
      signedName,
      signedAt: signedAtIso,
      ip,
      userAgent,
      signatureHash,
    },
  });

  const updated = await getHrDocument(input.companyId, existing.id);
  if (!updated) throw new HttpError(500, "Failed to load signed document.");
  return updated;
}
