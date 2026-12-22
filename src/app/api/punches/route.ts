import { requireCompany, viewerJson } from "@/lib/access";
import { currentPunchState, recordPunch, type PunchType } from "@/lib/punches";
import { getTimekeepingConfig, mealCopy } from "@/lib/timekeeping";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const TYPES = new Set(["clock_in", "clock_out", "meal_start", "meal_end", "break_start", "break_end"]);

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    const [state, config] = await Promise.all([
      currentPunchState(viewer.companyId, viewer.employeeId),
      getTimekeepingConfig(viewer.companyId),
    ]);
    return viewerJson({ state, config, mealCopy: mealCopy(config) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    const body = asRecord(await request.json());
    const punchType = typeof body.punchType === "string" ? body.punchType : "";
    if (!TYPES.has(punchType)) throw new HttpError(400, "Punch type is invalid.");
    const result = await recordPunch({
      companyId: viewer.companyId,
      employeeId: viewer.employeeId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      punchType: punchType as PunchType,
      latitude: body.latitude == null || body.latitude === "" ? null : Number(body.latitude),
      longitude: body.longitude == null || body.longitude === "" ? null : Number(body.longitude),
      accuracyMeters: body.accuracyMeters == null || body.accuracyMeters === "" ? null : Number(body.accuracyMeters),
    });
    return viewerJson(result, 201);
  } catch (error) {
    return jsonError(error);
  }
}
