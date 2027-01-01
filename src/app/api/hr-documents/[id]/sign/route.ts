import { requireCompany, viewerJson } from "@/lib/access";
import { extractRequestAuditMeta, signHrDocument } from "@/lib/hr-documents";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parsePositiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} must be a positive integer.`);
  return n;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) {
      throw new HttpError(400, "Your account must be linked to an employee record to sign HR documents.");
    }
    const { id } = await context.params;
    const docId = parsePositiveInt(id, "Document ID");
    const body = asRecord(await request.json());
    const { ip, userAgent } = extractRequestAuditMeta(request);

    const document = await signHrDocument({
      companyId: viewer.companyId,
      docId,
      employeeId: viewer.employeeId,
      signedName: String(body.signedName ?? ""),
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      ip,
      userAgent,
    });
    return viewerJson({ document });
  } catch (error) {
    return jsonError(error);
  }
}
