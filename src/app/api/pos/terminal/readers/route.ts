import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager, requirePosRegister } from "@/lib/pos-access";
import { readPosCompany } from "@/lib/pos-billing";
import { syncConnectAccount } from "@/lib/pos-connect";
import {
  listTerminalReaders,
  readPosHardwareConfig,
  registerTerminalReader,
  savePosHardwareConfig,
} from "@/lib/pos-terminal";
import { asRecord, HttpError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    await syncConnectAccount(viewer.companyId).catch(() => undefined);
    const company = await readPosCompany(viewer.companyId);
    if (!company.posStripeAccountId || !company.posStripeChargesEnabled) {
      const hardware = await readPosHardwareConfig(viewer.companyId);
      return viewerJson({
        connectReady: false,
        hardware,
        readers: [],
        locations: [],
      });
    }
    const listed = await listTerminalReaders(viewer.companyId);
    return viewerJson({
      connectReady: true,
      ...listed,
    });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const action = optionalString(body.action, "Action", 30) || "register";

    if (action === "hardware") {
      const receiptPaperWidth = body.receiptPaperWidth != null
        ? optionalString(body.receiptPaperWidth, "Receipt paper width", 10)
        : undefined;
      if (receiptPaperWidth !== undefined && receiptPaperWidth !== "80mm" && receiptPaperWidth !== "58mm") {
        throw new HttpError(400, "Receipt paper width must be 80mm or 58mm.");
      }
      const hardware = await savePosHardwareConfig(viewer.companyId, {
        receiptPaperWidth: receiptPaperWidth as "80mm" | "58mm" | undefined,
        autoOpenCashDrawer:
          body.autoOpenCashDrawer !== undefined ? Boolean(body.autoOpenCashDrawer) : undefined,
      });
      return viewerJson({ hardware });
    }

    if (action === "select") {
      const readerId = body.readerId === null ? null : optionalString(body.readerId, "Reader ID", 120) || null;
      const readerLabel =
        body.readerLabel === null ? null : optionalString(body.readerLabel, "Reader label", 120) || null;
      const locationId =
        body.locationId === null ? null : optionalString(body.locationId, "Location ID", 120) || null;
      const hardware = await savePosHardwareConfig(viewer.companyId, {
        stripeTerminalReaderId: readerId,
        stripeTerminalReaderLabel: readerId ? readerLabel : null,
        stripeTerminalLocationId: locationId !== undefined ? locationId : undefined,
      });
      return viewerJson({ hardware });
    }

    if (action !== "register") {
      throw new HttpError(400, "Unsupported terminal action.");
    }

    await syncConnectAccount(viewer.companyId).catch(() => undefined);
    const registrationCode = optionalString(body.registrationCode, "Registration code", 120);
    if (!registrationCode) {
      throw new HttpError(400, "Enter the reader registration code (or simulated-wpe in test mode).");
    }
    const result = await registerTerminalReader({
      companyId: viewer.companyId,
      companyName: viewer.companyName,
      registrationCode,
      label: optionalString(body.label, "Reader label", 120) || undefined,
      locationId: optionalString(body.locationId, "Location ID", 120) || undefined,
      address:
        body.address && typeof body.address === "object"
          ? {
              line1: optionalString((body.address as Record<string, unknown>).line1, "Street address", 120) || undefined,
              city: optionalString((body.address as Record<string, unknown>).city, "City", 80) || undefined,
              state: optionalString((body.address as Record<string, unknown>).state, "State", 40) || undefined,
              postalCode: optionalString((body.address as Record<string, unknown>).postalCode, "Postal code", 20) || undefined,
            }
          : undefined,
    });
    return viewerJson(result);
  });
}
