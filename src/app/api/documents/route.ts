import { requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { encryptDocumentPayload } from "@/lib/crypto-secret";
import { checkUploadedDocument, MAX_DOCUMENT_BYTES, storeDocumentBytes } from "@/lib/storage";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const documents = await sql(
      `select d.id, d.category, d.title, d.description, d.requires_ack as "requiresAck", d.current_version as "currentVersion",
              d.updated_at::text as "updatedAt"
       from company_documents d
       where d.company_id = $1
       order by d.category, d.title`,
      [viewer.companyId],
    );
    return viewerJson({ documents });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!runsPayroll(viewer.role) && viewer.role !== "manager") {
      throw new HttpError(403, "Managers and company admins only.");
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a PDF, DOCX, PNG, or JPG file.");
    if (file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) throw new HttpError(400, "Files must be 8 MB or smaller.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = checkUploadedDocument(bytes, file.name, file.type);
    if (!detected) throw new HttpError(400, "Upload a PDF, DOCX, PNG, or JPG file whose contents match its file type.");
    const category = String(form.get("category") ?? "policy");
    if (!["benefits", "handbook", "policy"].includes(category)) throw new HttpError(400, "Document category is invalid.");
    const title = String(form.get("title") ?? file.name).trim().slice(0, 120) || file.name;
    const description = String(form.get("description") ?? "").trim().slice(0, 1000);
    const requiresAck = String(form.get("requiresAck") ?? "") === "true";
    const stored = await storeDocumentBytes(viewer.companyId, file.name, bytes);
    const document = await sql<{ id: number }>(
      `insert into company_documents (company_id, category, title, description, requires_ack, current_version)
       values ($1, $2, $3, $4, $5, 1) returning id`,
      [viewer.companyId, category, title, description, requiresAck],
    );
    await sql(
      `insert into company_document_versions
        (document_id, company_id, version, filename, mime_type, byte_size, storage_kind, storage_key, content_base64, uploaded_by)
       values ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9)`,
      [
        document[0].id,
        viewer.companyId,
        file.name.slice(0, 160),
        detected.mime,
        bytes.length,
        stored.kind,
        stored.key,
        stored.kind === "postgres" ? encryptDocumentPayload(stored.contentBase64) : stored.contentBase64,
        viewer.sub,
      ],
    );
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "upload",
      entityType: "document",
      entityId: document[0].id,
      newValues: { title, category, filename: file.name },
    });
    return viewerJson({ id: document[0].id }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
