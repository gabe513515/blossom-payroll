import { viewerJson } from "@/lib/access";
import { posApi, requirePosManager } from "@/lib/pos-access";
import { acceptPosTerms } from "@/lib/pos-billing";
import { asRecord, HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    const body = asRecord(await request.json());
    if (body.accepted !== true) {
      throw new HttpError(400, "Accept the POS Merchant of Record terms to activate Blossom POS.");
    }
    await acceptPosTerms(viewer.companyId);
    return viewerJson({ ok: true });
  });
}
