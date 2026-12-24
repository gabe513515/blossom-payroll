import type Stripe from "stripe";
import { stripeClient } from "./billing";
import { isStripeError, logStripeError } from "./checkout";
import { sql } from "./db";
import {
  attachPaymentIntent,
  completePendingCardSale,
  createPosSale,
  getPosSale,
  getPosSaleByPaymentIntent,
  type PosSale,
} from "./pos";
import { readPosCompany } from "./pos-billing";
import { CONNECT_SETUP_MESSAGE } from "./pos-connect";
import { normalizePaperWidth, type ReceiptPaperWidth } from "./pos-receipt";
import { HttpError } from "./validate";

export type PosHardwareConfig = {
  stripeTerminalLocationId: string | null;
  stripeTerminalReaderId: string | null;
  stripeTerminalReaderLabel: string | null;
  receiptPaperWidth: ReceiptPaperWidth;
  autoOpenCashDrawer: boolean;
};

export type TerminalReaderSummary = {
  id: string;
  label: string;
  deviceType: string;
  status: string;
  location: string | null;
  ipAddress: string | null;
  serialNumber: string | null;
};

function asBool(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

function cleanOptionalId(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function readPosHardwareConfig(companyId: number): Promise<PosHardwareConfig> {
  const rows = await sql<{
    stripe_terminal_location_id: string | null;
    stripe_terminal_reader_id: string | null;
    stripe_terminal_reader_label: string | null;
    receipt_paper_width: string | null;
    auto_open_cash_drawer: boolean | number | null;
  }>(
    `select stripe_terminal_location_id,
            stripe_terminal_reader_id,
            stripe_terminal_reader_label,
            receipt_paper_width,
            auto_open_cash_drawer
     from companies
     where id = $1`,
    [companyId],
  );
  const row = rows[0];
  return {
    stripeTerminalLocationId: row?.stripe_terminal_location_id ?? null,
    stripeTerminalReaderId: row?.stripe_terminal_reader_id ?? null,
    stripeTerminalReaderLabel: row?.stripe_terminal_reader_label ?? null,
    receiptPaperWidth: normalizePaperWidth(row?.receipt_paper_width),
    autoOpenCashDrawer: asBool(row?.auto_open_cash_drawer),
  };
}

export async function savePosHardwareConfig(
  companyId: number,
  patch: Partial<PosHardwareConfig>,
): Promise<PosHardwareConfig> {
  const current = await readPosHardwareConfig(companyId);
  if (patch.receiptPaperWidth != null && patch.receiptPaperWidth !== "80mm" && patch.receiptPaperWidth !== "58mm") {
    throw new HttpError(400, "Receipt paper width must be 80mm or 58mm.");
  }
  const next: PosHardwareConfig = {
    stripeTerminalLocationId:
      patch.stripeTerminalLocationId !== undefined
        ? cleanOptionalId(patch.stripeTerminalLocationId)
        : current.stripeTerminalLocationId,
    stripeTerminalReaderId:
      patch.stripeTerminalReaderId !== undefined
        ? cleanOptionalId(patch.stripeTerminalReaderId)
        : current.stripeTerminalReaderId,
    stripeTerminalReaderLabel:
      patch.stripeTerminalReaderLabel !== undefined
        ? cleanOptionalId(patch.stripeTerminalReaderLabel)
        : current.stripeTerminalReaderLabel,
    receiptPaperWidth: patch.receiptPaperWidth ?? current.receiptPaperWidth,
    autoOpenCashDrawer:
      patch.autoOpenCashDrawer !== undefined ? Boolean(patch.autoOpenCashDrawer) : current.autoOpenCashDrawer,
  };
  await sql(
    `update companies
     set stripe_terminal_location_id = $2,
         stripe_terminal_reader_id = $3,
         stripe_terminal_reader_label = $4,
         receipt_paper_width = $5,
         auto_open_cash_drawer = $6
     where id = $1`,
    [
      companyId,
      next.stripeTerminalLocationId,
      next.stripeTerminalReaderId,
      next.stripeTerminalReaderLabel,
      next.receiptPaperWidth,
      next.autoOpenCashDrawer,
    ],
  );
  return readPosHardwareConfig(companyId);
}

export async function requireTerminalConnect(
  companyId: number,
  stripeOverride?: Stripe | null,
): Promise<{ stripe: Stripe; accountId: string; hardware: PosHardwareConfig }> {
  const company = await readPosCompany(companyId);
  if (!company.posStripeAccountId || !company.posStripeChargesEnabled) {
    throw new HttpError(
      409,
      company.posStripeAccountId
        ? "Finish Stripe Connect onboarding before using Stripe Terminal readers. Cash sales still work."
        : "Connect this business to Stripe before using Stripe Terminal readers. Cash sales still work.",
      "connect_required",
    );
  }
  const stripe = stripeOverride !== undefined ? stripeOverride : stripeClient();
  if (!stripe) {
    throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
  }
  const hardware = await readPosHardwareConfig(companyId);
  return { stripe, accountId: company.posStripeAccountId, hardware };
}

function mapReader(reader: Stripe.Terminal.Reader): TerminalReaderSummary {
  const loc = reader.location;
  const locationId = typeof loc === "string" ? loc : loc?.id ?? null;
  return {
    id: reader.id,
    label: reader.label || reader.device_type || reader.id,
    deviceType: reader.device_type,
    status: reader.status ?? "offline",
    location: locationId,
    ipAddress: reader.ip_address ?? null,
    serialNumber: reader.serial_number ?? null,
  };
}

function mapTerminalError(context: string, error: unknown): never {
  logStripeError(context, error);
  if (error instanceof HttpError) throw error;
  if (isStripeError(error)) {
    const lower = error.message.toLowerCase();
    if (lower.includes("connect")) {
      throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
    }
    throw new HttpError(502, error.message || "Stripe Terminal request failed.");
  }
  throw error;
}

export async function createTerminalConnectionToken(
  companyId: number,
  stripeOverride?: Stripe | null,
): Promise<{ secret: string; locationId: string | null }> {
  const { stripe, accountId, hardware } = await requireTerminalConnect(companyId, stripeOverride);
  try {
    const token = await stripe.terminal.connectionTokens.create(
      hardware.stripeTerminalLocationId ? { location: hardware.stripeTerminalLocationId } : {},
      { stripeAccount: accountId },
    );
    return { secret: token.secret, locationId: hardware.stripeTerminalLocationId };
  } catch (error) {
    mapTerminalError("POS terminal connection token failed", error);
  }
}

export async function listTerminalReaders(
  companyId: number,
  stripeOverride?: Stripe | null,
): Promise<{
  hardware: PosHardwareConfig;
  readers: TerminalReaderSummary[];
  locations: Array<{ id: string; displayName: string }>;
}> {
  const { stripe, accountId, hardware } = await requireTerminalConnect(companyId, stripeOverride);
  try {
    const [readersRes, locationsRes] = await Promise.all([
      stripe.terminal.readers.list({ limit: 25 }, { stripeAccount: accountId }),
      stripe.terminal.locations.list({ limit: 10 }, { stripeAccount: accountId }),
    ]);
    return {
      hardware,
      readers: readersRes.data.map(mapReader),
      locations: locationsRes.data.map((loc) => ({ id: loc.id, displayName: loc.display_name })),
    };
  } catch (error) {
    mapTerminalError("POS terminal list readers failed", error);
  }
}

export async function registerTerminalReader(
  input: {
    companyId: number;
    companyName: string;
    registrationCode: string;
    label?: string;
    locationId?: string;
    address?: {
      line1?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      country?: string;
    };
  },
  stripeOverride?: Stripe | null,
): Promise<{ reader: TerminalReaderSummary; hardware: PosHardwareConfig }> {
  const registrationCode = input.registrationCode.trim();
  if (!registrationCode) {
    throw new HttpError(400, "Enter the Stripe Terminal reader registration code (or simulated-wpe in test mode).");
  }
  const { stripe, accountId, hardware } = await requireTerminalConnect(input.companyId, stripeOverride);
  try {
    let locationId = cleanOptionalId(input.locationId) ?? hardware.stripeTerminalLocationId;
    if (!locationId) {
      const existing = await stripe.terminal.locations.list({ limit: 1 }, { stripeAccount: accountId });
      if (existing.data[0]) {
        locationId = existing.data[0].id;
      } else {
        const createdLocation = await stripe.terminal.locations.create(
          {
            display_name: input.companyName || "Main Register",
            address: {
              line1: input.address?.line1?.trim() || "100 Main St",
              city: input.address?.city?.trim() || "Midland",
              state: input.address?.state?.trim() || "TX",
              postal_code: input.address?.postalCode?.trim() || "79701",
              country: input.address?.country?.trim() || "US",
            },
          },
          { stripeAccount: accountId },
        );
        locationId = createdLocation.id;
      }
    }

    const label = input.label?.trim() || "Countertop Reader";
    const created = await stripe.terminal.readers.create(
      {
        registration_code: registrationCode,
        label,
        location: locationId,
      },
      { stripeAccount: accountId },
    );
    const summary = mapReader(created);
    const updatedHardware = await savePosHardwareConfig(input.companyId, {
      stripeTerminalLocationId: locationId,
      stripeTerminalReaderId: summary.id,
      stripeTerminalReaderLabel: summary.label,
    });
    return { reader: summary, hardware: updatedHardware };
  } catch (error) {
    mapTerminalError("POS terminal reader registration failed", error);
  }
}

export async function createTerminalCharge(
  input: {
    companyId: number;
    cashierSub: string;
    companyName: string;
    lines: Array<{ itemId: number; qty: number }>;
    discountCents?: number;
    discountPercent?: number;
    tipCents?: number;
    customerEmail?: string;
    notes?: string;
    readerId?: string | null;
    dispatchToReader?: boolean;
    orderType?: unknown;
    cashierEmployeeId?: number | null;
  },
  stripeOverride?: Stripe | null,
): Promise<{
  sale: PosSale;
  paymentIntentId: string;
  clientSecret: string | null;
  readerId: string | null;
  readerActionStatus: string | null;
}> {
  const { stripe, accountId, hardware } = await requireTerminalConnect(input.companyId, stripeOverride);
  const targetReaderId =
    input.readerId !== undefined ? cleanOptionalId(input.readerId) : hardware.stripeTerminalReaderId;

  const sale = await createPosSale({
    companyId: input.companyId,
    cashierSub: input.cashierSub,
    paymentMethod: "card",
    status: "pending",
    lines: input.lines,
    discountCents: input.discountCents ?? 0,
    discountPercent: input.discountPercent ?? 0,
    tipCents: input.tipCents ?? 0,
    customerEmail: input.customerEmail ?? "",
    notes: input.notes ?? "",
    orderType: input.orderType,
    cashierEmployeeId: input.cashierEmployeeId ?? null,
  });

  try {
    const paymentIntent = await stripe.paymentIntents.create(
      {
        amount: sale.totalCents,
        currency: "usd",
        allowed_payment_method_types: ["card_present"],
        capture_method: "automatic",
        description: `Receipt ${sale.receiptNumber} · ${input.companyName}`,
        receipt_email: sale.customerEmail || undefined,
        metadata: {
          kind: "pos_terminal_sale",
          companyId: String(input.companyId),
          saleId: String(sale.id),
          receiptNumber: sale.receiptNumber,
        },
      },
      { stripeAccount: accountId },
    );

    await attachPaymentIntent(input.companyId, sale.id, paymentIntent.id);

    let readerActionStatus: string | null = null;
    const shouldDispatch = input.dispatchToReader !== false && Boolean(targetReaderId);
    if (shouldDispatch && targetReaderId) {
      const readerState = await stripe.terminal.readers.processPaymentIntent(
        targetReaderId,
        { payment_intent: paymentIntent.id },
        { stripeAccount: accountId },
      );
      readerActionStatus = !("deleted" in readerState && readerState.deleted) ? readerState.action?.status ?? "in_progress" : "in_progress";
    }

    const updatedSale = await getPosSale(input.companyId, sale.id);
    return {
      sale: updatedSale,
      paymentIntentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret ?? null,
      readerId: shouldDispatch ? targetReaderId : null,
      readerActionStatus,
    };
  } catch (error) {
    await sql("update pos_sales set status = 'voided' where company_id = $1 and id = $2 and status = 'pending'", [
      input.companyId,
      sale.id,
    ]).catch(() => undefined);
    mapTerminalError("POS terminal charge failed", error);
  }
}

export async function completeTerminalCharge(
  input: {
    companyId: number;
    saleId?: number;
    paymentIntentId?: string;
  },
  stripeOverride?: Stripe | null,
): Promise<{ paid: boolean; status: string; sale: PosSale }> {
  const { stripe, accountId } = await requireTerminalConnect(input.companyId, stripeOverride);
  let sale: PosSale | null = null;
  if (input.saleId) {
    sale = await getPosSale(input.companyId, input.saleId);
  } else if (input.paymentIntentId) {
    sale = await getPosSaleByPaymentIntent(input.companyId, input.paymentIntentId);
  }
  if (!sale) throw new HttpError(404, "That pending terminal sale was not found.");

  const paymentIntentId = input.paymentIntentId?.trim() || sale.stripePaymentIntentId;
  if (!paymentIntentId) {
    throw new HttpError(400, "That sale does not have a Stripe PaymentIntent attached.");
  }

  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {}, { stripeAccount: accountId });
    if (intent.metadata?.kind !== "pos_terminal_sale") {
      throw new HttpError(400, "That PaymentIntent is not a Blossom POS Terminal sale.");
    }
    if (Number(intent.metadata.companyId) !== input.companyId) {
      throw new HttpError(403, "That PaymentIntent does not belong to this company.");
    }
    if (intent.status !== "succeeded") {
      return { paid: false, status: intent.status, sale };
    }
    const completed = await completePendingCardSale({
      companyId: input.companyId,
      saleId: sale.id,
      paymentIntentId: intent.id,
      checkoutSessionId: null,
    });
    return { paid: true, status: intent.status, sale: completed };
  } catch (error) {
    mapTerminalError("POS terminal complete failed", error);
  }
}
