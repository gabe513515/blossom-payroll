import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { bumpKitchenTicket, listKitchenQueue, recallKitchenTicket } from "@/lib/pos-kitchen";
import { asRecord, HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    return viewerJson({ tickets: await listKitchenQueue(viewer.companyId), serverTime: new Date().toISOString() });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const saleId = Number(body.saleId);
    if (!Number.isInteger(saleId) || saleId <= 0) throw new HttpError(400, "Choose an order to bump.");
    const action = body.action === "recall" ? "recall" : "bump";
    const result = action === "recall"
      ? await recallKitchenTicket(viewer.companyId, saleId)
      : await bumpKitchenTicket(viewer.companyId, saleId);
    return viewerJson({ ...result, tickets: await listKitchenQueue(viewer.companyId) });
  });
}
