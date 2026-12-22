import { requireApprover, viewerJson } from "@/lib/access";
import { recordPunch, type PunchType } from "@/lib/punches";
import { asRecord, HttpError, jsonError, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const punchType = typeof body.punchType === "string" ? body.punchType : "clock_in";
    const reason = requiredString(body.reason, "Override reason", 300);
    const result = await recordPunch({
      companyId: manager.companyId,
      employeeId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      punchType: punchType as PunchType,
      latitude: body.latitude == null ? null : Number(body.latitude),
      longitude: body.longitude == null ? null : Number(body.longitude),
      accuracyMeters: body.accuracyMeters == null ? null : Number(body.accuracyMeters),
      overrideReason: reason,
      overrideBy: manager.sub,
    });
    if (!result) throw new HttpError(400, "Could not record the override punch.");
    return viewerJson(result, 201);
  } catch (error) {
    return jsonError(error);
  }
}
