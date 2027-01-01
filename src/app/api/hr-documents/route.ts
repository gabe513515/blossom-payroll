import { requireCompany, requireManager, seesTeam, viewerJson } from "@/lib/access";
import { listHrDocuments, sendHrDocument, type HrDocType } from "@/lib/hr-documents";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parsePositiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} must be a positive integer.`);
  return n;
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const mineOnly = url.searchParams.get("mine") === "1" || !seesTeam(viewer.role);
    if (mineOnly) {
      if (viewer.employeeId == null) return viewerJson({ documents: [] });
      const documents = await listHrDocuments({
        companyId: viewer.companyId,
        employeeId: viewer.employeeId,
      });
      return viewerJson({ documents });
    }
    const documents = await listHrDocuments({ companyId: viewer.companyId });
    return viewerJson({ documents });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const docType = String(body.docType ?? "") as HrDocType;
    if (docType !== "offer_letter" && docType !== "handbook") {
      throw new HttpError(400, "docType must be offer_letter or handbook.");
    }
    const employeeId = parsePositiveInt(body.employeeId, "Employee");
    const sourceId = body.sourceId != null && body.sourceId !== "" ? parsePositiveInt(body.sourceId, "Source ID") : null;
    const document = await sendHrDocument({
      companyId: manager.companyId,
      employeeId,
      docType,
      title: String(body.title ?? ""),
      body: String(body.body ?? ""),
      sourceId,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    return viewerJson({ document }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
