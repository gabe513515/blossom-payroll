import { requireManager, viewerJson } from "@/lib/access";
import { listProxyGrants, setProxyGrantActive } from "@/lib/proxy-session";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireManager(request);
    if (viewer instanceof Response) return viewer;
    const { requireStepUp } = await import("@/lib/step-up");
    await requireStepUp(request);
    if (viewer.proxy) throw new HttpError(400, "Stop proxying before changing delegate grants.");
    const id = requiredId((await context.params).id, "Grant");
    const body = asRecord(await request.json());
    const active = body.active === true || body.active === "true";
    await setProxyGrantActive(viewer.companyId, id, active);
    return viewerJson({ grants: await listProxyGrants(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
