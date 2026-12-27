import { requireApprover, viewerJson } from "@/lib/access";
import { declineCorrectiveAction } from "@/lib/corrective-actions";
import { asRecord, jsonError, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Corrective action");
    const body = asRecord(await request.json());
    const witnessNote = requiredString(body.witnessNote, "Witness or note", 500);
    return viewerJson(await declineCorrectiveAction(viewer, id, witnessNote));
  } catch (error) {
    return jsonError(error);
  }
}
