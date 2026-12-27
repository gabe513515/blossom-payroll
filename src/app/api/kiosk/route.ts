import { requireManager } from "@/lib/access";
import {
  listCompanyWorksites,
  lookupKioskEmployeeByPin,
  submitKioskPunch,
} from "@/lib/kiosk";
import { getCompanyProfile } from "@/lib/queries";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const [company, worksites] = await Promise.all([
      getCompanyProfile(manager.companyId),
      listCompanyWorksites(manager.companyId),
    ]);
    return Response.json({
      companyName: company.name,
      timezone: company.timezone || "America/Chicago",
      worksiteCount: worksites.length,
      hasGeofence: worksites.length > 0,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const mode = body.mode === "punch" ? "punch" : "lookup";

    if (mode === "lookup") {
      const employee = await lookupKioskEmployeeByPin(manager.companyId, body.pin);
      return Response.json({ employee });
    }

    const action = body.action === "clock_out" ? "clock_out" : body.action === "clock_in" ? "clock_in" : null;
    if (!action) throw new HttpError(400, "Action must be clock_in or clock_out.");

    const result = await submitKioskPunch({
      companyId: manager.companyId,
      pin: body.pin,
      action,
      timesheetDecision: body.timesheetDecision,
      denialReason: body.denialReason,
      latitude: typeof body.latitude === "number" ? body.latitude : null,
      longitude: typeof body.longitude === "number" ? body.longitude : null,
      accuracyMeters: typeof body.accuracyMeters === "number" ? body.accuracyMeters : null,
      requireGeofence: Boolean(body.requireGeofence),
      actorSub: manager.sub,
      actorEmail: manager.email,
    });

    return Response.json(result, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
