import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { createBinPrepLog, listBinPrepLogs } from "@/lib/pos-bin-store";
import { asRecord, optionalString, requiredDate, requiredId, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const url = new URL(request.url);
    const logs = await listBinPrepLogs(
      viewer.companyId,
      url.searchParams.get("startDate") ?? undefined,
      url.searchParams.get("endDate") ?? undefined,
    );
    return viewerJson({ logs });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const log = await createBinPrepLog({
      companyId: viewer.companyId,
      createdBy: viewer.sub,
      itemId: requiredId(body.itemId, "Item"),
      logDate: requiredDate(body.logDate, "Date"),
      hourOfDay: Math.round(requiredNumber(body.hourOfDay ?? body.hour, "Hour")),
      preppedQty: Math.round(requiredNumber(body.preppedQty, "Prepped quantity")),
      wasteQty: Math.round(requiredNumber(body.wasteQty ?? 0, "Waste quantity")),
      notes: optionalString(body.notes, "Notes", 240),
    });
    return viewerJson({ log });
  });
}
