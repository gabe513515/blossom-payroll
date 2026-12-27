import { requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { decryptDocumentPayload } from "@/lib/crypto-secret";
import { loadDocumentBytes } from "@/lib/storage";
import { asRecord, HttpError, jsonError, optionalString, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

function canManageDocuments(role: Parameters<typeof runsPayroll>[0]): boolean {
  return runsPayroll(role) || role === "manager";
}

function contentDisposition(filename: string, inline: boolean): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "") || "document";
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Document");
    const url = new URL(request.url);
    const versionParam = url.searchParams.get("version");
    const rows = await sql<{
      filename: string;
      mime_type: string;
      storage_kind: string;
      storage_key: string;
      content_base64: string;
    }>(
      `select v.filename, v.mime_type, v.storage_kind, v.storage_key, v.content_base64
       from company_document_versions v
       join company_documents d on d.id = v.document_id
       where d.company_id = $1 and d.id = $2
         and v.version = coalesce($3, d.current_version)
       limit 1`,
      [viewer.companyId, id, versionParam ? Number(versionParam) : null],
    );
    if (!rows[0]) throw new HttpError(404, "Document was not found.");
    const payload = rows[0].storage_kind === "postgres" ? decryptDocumentPayload(rows[0].content_base64) : rows[0].content_base64;
    const bytes = await loadDocumentBytes(rows[0].storage_kind, rows[0].storage_key, payload);
    // PDFs and images can be opened in the browser when ?inline=1 is set; DOCX always downloads.
    const inline =
      url.searchParams.get("inline") === "1" &&
      ["application/pdf", "image/png", "image/jpeg"].includes(rows[0].mime_type);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": rows[0].mime_type,
        "content-disposition": contentDisposition(rows[0].filename, inline),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    const id = requiredId((await context.params).id, "Document");
    const version = (
      await sql<{ id: number }>(
        `select v.id
         from company_document_versions v
         join company_documents d on d.id = v.document_id
         where d.company_id = $1 and d.id = $2 and v.version = d.current_version`,
        [viewer.companyId, id],
      )
    )[0];
    if (!version) throw new HttpError(404, "Document was not found.");
    await sql(
      `insert into document_acknowledgments (company_id, document_id, version_id, employee_id)
       values ($1, $2, $3, $4)
       on conflict (document_id, employee_id, version_id) do nothing`,
      [viewer.companyId, id, version.id, viewer.employeeId],
    );
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}

/** Edit an uploaded document's title and description. Managers and company admins only. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canManageDocuments(viewer.role)) throw new HttpError(403, "Managers and company admins only.");
    const id = requiredId((await context.params).id, "Document");
    const existing = (
      await sql<{ title: string; description: string }>(
        "select title, description from company_documents where id = $1 and company_id = $2",
        [id, viewer.companyId],
      )
    )[0];
    if (!existing) throw new HttpError(404, "Document was not found.");
    const body = asRecord(await request.json());
    const title = body.title == null ? existing.title : requiredString(body.title, "Title", 120);
    const description = body.description == null ? existing.description : optionalString(body.description, "Description", 1000);
    await sql(
      "update company_documents set title = $1, description = $2, updated_at = now() where id = $3 and company_id = $4",
      [title, description, id, viewer.companyId],
    );
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "update",
      entityType: "document",
      entityId: id,
      oldValues: existing,
      newValues: { title, description },
    });
    return viewerJson({ ok: true, title, description });
  } catch (error) {
    return jsonError(error);
  }
}

/** Delete an uploaded document, its versions, and acknowledgments. Managers and company admins only. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canManageDocuments(viewer.role)) throw new HttpError(403, "Managers and company admins only.");
    const id = requiredId((await context.params).id, "Document");
    const existing = (
      await sql<{ title: string }>("select title from company_documents where id = $1 and company_id = $2", [id, viewer.companyId])
    )[0];
    if (!existing) throw new HttpError(404, "Document was not found.");
    await sql("delete from document_acknowledgments where document_id = $1 and company_id = $2", [id, viewer.companyId]);
    await sql("delete from company_document_versions where document_id = $1 and company_id = $2", [id, viewer.companyId]);
    await sql("delete from company_documents where id = $1 and company_id = $2", [id, viewer.companyId]);
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "delete",
      entityType: "document",
      entityId: id,
      oldValues: { title: existing.title },
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
