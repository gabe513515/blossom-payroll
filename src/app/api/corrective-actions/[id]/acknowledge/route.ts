import { requireCompany, viewerJson } from "@/lib/access";
import { acknowledgeCorrectiveAction } from "@/lib/corrective-actions";
import { jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Corrective action");
    return viewerJson(await acknowledgeCorrectiveAction(viewer, id));
  } catch (error) {
    return jsonError(error);
  }
}
