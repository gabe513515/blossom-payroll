import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { getOffer, resendOffer } from "@/lib/offers";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Offer");
    const offer = await getOffer(manager.companyId, id);
    if (!offer) throw new HttpError(404, "Offer was not found.");
    return viewerJson({ offer: runsPayroll(manager.role) ? offer : { ...offer, payRate: 0 } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Offer");
    const result = await resendOffer(manager.companyId, manager.companyName, id);
    return viewerJson(result);
  } catch (error) {
    return jsonError(error);
  }
}
