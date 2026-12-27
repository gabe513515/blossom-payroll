import { requireApprover, viewerJson } from "@/lib/access";
import { previewCorrectiveAction } from "@/lib/corrective-actions";
import { isOffenseTier } from "@/lib/corrective-discipline";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const offenseTier = url.searchParams.get("offenseTier");
    if (!isOffenseTier(offenseTier)) {
      throw new HttpError(400, "Offense tier must be regular, moderate, or serious.");
    }
    return viewerJson(
      await previewCorrectiveAction(viewer, requiredId(url.searchParams.get("employeeId"), "Employee"), offenseTier),
    );
  } catch (error) {
    return jsonError(error);
  }
}
