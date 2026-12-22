import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { binChartsCsvResponse, loadBinChartsPayload } from "@/lib/pos-bin-store";
import { HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const url = new URL(request.url);
    const payload = await loadBinChartsPayload(viewer.companyId, {
      dayOfWeek: url.searchParams.get("dayOfWeek"),
      lookbackDays: url.searchParams.get("lookbackDays"),
      safetyBufferPct: url.searchParams.get("safetyBufferPct"),
      period: url.searchParams.get("period"),
    });
    if (url.searchParams.get("export") === "csv") {
      if (!payload.chart) throw new HttpError(409, "Enable Bin Charts before exporting the kitchen sheet.");
      return binChartsCsvResponse(payload.chart);
    }
    return viewerJson(payload);
  });
}
