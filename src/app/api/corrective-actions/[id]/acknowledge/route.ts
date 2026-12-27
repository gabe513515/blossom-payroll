import { requireCompany, viewerJson } from "@/lib/access";
import { acknowledgeCorrectiveAction } from "@/lib/corrective-actions";
import { asRecord, jsonError, optionalString, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Corrective action");
    let statement = "";
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = asRecord(await request.json());
      statement = optionalString(body.statement, "Employee statement", 1000);
    }
    return viewerJson(await acknowledgeCorrectiveAction(viewer, id, statement));
  } catch (error) {
    return jsonError(error);
  }
}
