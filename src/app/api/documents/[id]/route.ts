import { requireCompany, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { loadDocumentBytes } from "@/lib/storage";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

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
    const bytes = await loadDocumentBytes(rows[0].storage_kind, rows[0].storage_key, rows[0].content_base64);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": rows[0].mime_type,
        "content-disposition": `attachment; filename="${rows[0].filename.replace(/"/g, "")}"`,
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
