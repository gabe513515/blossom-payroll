import { requireApprover, viewerJson } from "@/lib/access";
import { loadTimesheetManager } from "@/lib/maintenance";
import { isIsoDate } from "@/lib/dates";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const start = url.searchParams.get("start") ?? undefined;
    const end = url.searchParams.get("end") ?? undefined;
    if ((start && !isIsoDate(start)) || (end && !isIsoDate(end))) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    return viewerJson(await loadTimesheetManager(viewer, start, end));
  } catch (error) {
    return jsonError(error);
  }
}
