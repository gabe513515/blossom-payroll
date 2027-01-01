import { requireCompany, seesTeam, viewerJson } from "@/lib/access";
import { getHrDocument } from "@/lib/hr-documents";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parsePositiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} must be a positive integer.`);
  return n;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const { id } = await context.params;
    const docId = parsePositiveInt(id, "Document ID");
    const document = await getHrDocument(viewer.companyId, docId);
    if (!document) throw new HttpError(404, "Document was not found.");
    if (!seesTeam(viewer.role) && viewer.employeeId !== document.employeeId) {
      throw new HttpError(403, "You can only view your own HR documents.");
    }
    return viewerJson({ document });
  } catch (error) {
    return jsonError(error);
  }
}
