import { requireCompany, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { i9OfficialPdfStatus, loadI9OfficialPdf, saveI9OfficialPdf } from "@/lib/i9-docs";
import { getOnboardingRecord } from "@/lib/offers";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function canAccessI9(request: Request, employeeId: number) {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  const hiring = viewer.role === "admin" || viewer.role === "manager" || viewer.role === "specialist";
  const self = viewer.employeeId === employeeId;
  if (!hiring && !self) {
    throw new HttpError(403, "Only company owners, managers, and this employee can open the official Form I-9.");
  }
  const record = await getOnboardingRecord(viewer.companyId, employeeId);
  if (!record) throw new HttpError(404, "Employee was not found.");
  return viewer;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = requiredId((await context.params).id, "Employee");
    const viewer = await canAccessI9(request, id);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    if (url.searchParams.get("status") === "1") {
      return viewerJson(await i9OfficialPdfStatus(viewer.companyId, id));
    }
    const file = await loadI9OfficialPdf(viewer.companyId, id);
    if (!file) throw new HttpError(404, "No official Form I-9 file is on file yet.");
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "content-type": file.mime,
        "content-disposition": `attachment; filename="${file.filename.replace(/"/g, "")}"`,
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
    const id = requiredId((await context.params).id, "Employee");
    const viewer = await canAccessI9(request, id);
    if (viewer instanceof Response) return viewer;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a PDF, PNG, or JPG of the official signed Form I-9.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const saved = await saveI9OfficialPdf({
      companyId: viewer.companyId,
      employeeId: id,
      filename: file.name,
      declaredType: file.type,
      bytes,
    });
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "upload",
      entityType: "i9_official_pdf",
      entityId: id,
      newValues: { filename: saved.filename, mime: saved.mime },
    });
    return viewerJson({ ...saved, ...(await i9OfficialPdfStatus(viewer.companyId, id)) }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
