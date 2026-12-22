import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { readPosCompany, savePosTaxRate } from "@/lib/pos-billing";
import { asRecord, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const bps =
      body.taxRateBps != null
        ? Math.round(requiredNumber(body.taxRateBps, "Tax rate"))
        : Math.round(requiredNumber(body.taxRatePercent, "Tax rate") * 100);
    await savePosTaxRate(viewer.companyId, bps);
    const company = await readPosCompany(viewer.companyId);
    return viewerJson({ taxRateBps: company.posTaxRateBps });
  });
}
