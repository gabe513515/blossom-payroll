import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { completeTerminalCharge } from "@/lib/pos-terminal";
import { asRecord, HttpError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const saleId = body.saleId != null ? Number(body.saleId) : undefined;
    const paymentIntentId = optionalString(body.paymentIntentId, "PaymentIntent ID", 120) || undefined;
    if ((!saleId || !Number.isInteger(saleId) || saleId <= 0) && !paymentIntentId) {
      throw new HttpError(400, "Provide saleId or paymentIntentId to confirm the terminal payment.");
    }
    const result = await completeTerminalCharge({
      companyId: viewer.companyId,
      saleId: saleId && Number.isInteger(saleId) && saleId > 0 ? saleId : undefined,
      paymentIntentId,
    });
    return viewerJson(result);
  });
}
