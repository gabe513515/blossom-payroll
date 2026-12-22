import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { parseBinLookbackDays } from "@/lib/pos-bin-charts";
import { readBinSettings, saveBinSettings } from "@/lib/pos-bin-store";
import { asRecord, HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function optionalBool(value: unknown): boolean | undefined {
  if (value == null) return undefined;
  if (value === true || value === false) return value;
  throw new HttpError(400, "Bin Charts enabled must be true or false.");
}

function optionalNumber(value: unknown, label: string): number | undefined {
  if (value == null || value === "") return undefined;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) throw new HttpError(400, `${label} must be a number.`);
  return parsed;
}

export async function PUT(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const current = await readBinSettings(viewer.companyId);
    const enabled = optionalBool(body.binChartsEnabled ?? body.enabled);
    const lookbackRaw = optionalNumber(body.lookbackDays ?? body.binLookbackDays, "Lookback days");
    const buffer = optionalNumber(body.safetyBufferPct ?? body.binSafetyBufferPct, "Safety buffer");
    const openHour = optionalNumber(body.openHour ?? body.binOpenHour, "Open hour");
    const closeHour = optionalNumber(body.closeHour ?? body.binCloseHour, "Close hour");
    if (lookbackRaw != null && lookbackRaw !== 14 && lookbackRaw !== 28 && lookbackRaw !== 56) {
      throw new HttpError(400, "Lookback must be 14, 28, or 56 days.");
    }
    const settings = await saveBinSettings(viewer.companyId, {
      enabled: enabled ?? current.enabled,
      lookbackDays: lookbackRaw != null ? parseBinLookbackDays(lookbackRaw) : current.lookbackDays,
      safetyBufferPct: buffer ?? current.safetyBufferPct,
      openHour: openHour ?? current.openHour,
      closeHour: closeHour ?? current.closeHour,
    });
    return viewerJson({ settings });
  });
}
