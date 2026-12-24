import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager, requirePosRegister } from "@/lib/pos-access";
import { clockWithPin, setEmployeeClockPin } from "@/lib/pos-clock-pin";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Staff PIN clock-in/out at the register. Terminated employees are rejected with 403. */
export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    if (!(await rateLimit(clientKey(request, "pos-clock-pin"), 30, 10 * 60 * 1000))) {
      throw new HttpError(429, "Too many PIN attempts. Wait a few minutes and try again.");
    }
    const body = asRecord(await request.json());
    const action = body.action === "clock_in" || body.action === "clock_out" ? body.action : "toggle";
    const result = await clockWithPin({
      companyId: viewer.companyId,
      pin: body.pin,
      action,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
    });
    return viewerJson(result);
  });
}

/** Manager sets or clears an employee's register clock PIN. */
export async function PUT(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    return viewerJson(await setEmployeeClockPin(viewer.companyId, employeeId, body.pin ?? null));
  });
}
