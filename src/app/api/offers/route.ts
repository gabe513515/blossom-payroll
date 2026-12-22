import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { createOffer, listOffers } from "@/lib/offers";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const offers = await listOffers(manager.companyId);
    if (runsPayroll(manager.role)) return viewerJson({ offers });
    return viewerJson({
      offers: offers.map((offer) => ({ ...offer, payRate: 0 })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const result = await createOffer(manager.companyId, manager.companyName, manager.sub, body);
    return viewerJson(result, 201);
  } catch (error) {
    return jsonError(error);
  }
}
