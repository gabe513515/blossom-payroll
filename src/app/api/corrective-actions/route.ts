import { requireApprover, requireCompany, viewerJson } from "@/lib/access";
import { issueCorrectiveAction, loadCorrectiveDesk } from "@/lib/corrective-actions";
import { isOffenseTier } from "@/lib/corrective-discipline";
import {
  asRecord,
  HttpError,
  jsonError,
  optionalString,
  requiredDate,
  requiredId,
  requiredString,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const employeeParam = url.searchParams.get("employeeId");
    const employeeId = employeeParam ? requiredId(employeeParam, "Employee") : undefined;
    if (viewer.role === "employee" && employeeId != null && employeeId !== viewer.employeeId) {
      throw new HttpError(403, "You can only view your own corrective actions.");
    }
    return viewerJson(await loadCorrectiveDesk(viewer, viewer.role === "employee" ? undefined : employeeId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const offenseTier = body.offenseTier;
    if (!isOffenseTier(offenseTier)) {
      throw new HttpError(400, "Offense tier must be regular, moderate, or serious.");
    }
    const expiresOn =
      body.expiresOn == null || body.expiresOn === "" ? undefined : requiredDate(body.expiresOn, "Expiration date");
    return viewerJson(
      await issueCorrectiveAction(viewer, {
        employeeId: requiredId(body.employeeId, "Employee"),
        offenseTier,
        offenseCode: requiredString(body.offenseCode, "Offense", 80),
        incidentDate: requiredDate(body.incidentDate, "Incident date"),
        expiresOn,
        notes: optionalString(body.notes, "Notes", 2000),
        confirmTermination: body.confirmTermination === true || body.confirmTermination === "true",
      }),
      201,
    );
  } catch (error) {
    return jsonError(error);
  }
}
