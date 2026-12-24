import { viewerJson } from "@/lib/access";
import { stripeClient, stripeId } from "@/lib/billing";
import { checkoutIntegrationIdentifier, isStripeError, logStripeError } from "@/lib/checkout";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { readPosCompany } from "@/lib/pos-billing";
import { CONNECT_SETUP_MESSAGE, syncConnectAccount } from "@/lib/pos-connect";
import { attachCheckoutSession, createPosSale } from "@/lib/pos";
import { appOrigin } from "@/lib/session";
import { asRecord, HttpError, optionalString, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

function cartLines(value: unknown): Array<{ itemId: number; qty: number }> {
  if (!Array.isArray(value) || value.length === 0) throw new HttpError(400, "Add at least one item to the cart.");
  return value.map((line, index) => {
    if (!line || typeof line !== "object") throw new HttpError(400, `Cart line ${index + 1} is invalid.`);
    const row = line as { itemId?: unknown; qty?: unknown };
    const itemId = Number(row.itemId);
    const qty = Number(row.qty);
    if (!Number.isInteger(itemId) || itemId <= 0) throw new HttpError(400, "Each cart line needs an item.");
    if (!Number.isInteger(qty) || qty <= 0) throw new HttpError(400, "Each cart line needs a quantity.");
    return { itemId, qty };
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    await syncConnectAccount(viewer.companyId).catch(() => undefined);
    const company = await readPosCompany(viewer.companyId);
    if (!company.posStripeAccountId || !company.posStripeChargesEnabled) {
      throw new HttpError(
        409,
        company.posStripeAccountId
          ? "Finish Stripe Connect onboarding before taking card payments. Cash sales still work."
          : "Connect this business to Stripe before taking card payments. Cash sales still work.",
        "connect_required",
      );
    }
    const stripe = stripeClient();
    if (!stripe) throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");

    const body = asRecord(await request.json());
    const sale = await createPosSale({
      companyId: viewer.companyId,
      cashierSub: viewer.sub,
      paymentMethod: "card",
      status: "pending",
      lines: cartLines(body.lines),
      discountCents: body.discountCents != null ? Math.round(requiredNumber(body.discountCents, "Discount")) : 0,
      discountPercent: body.discountPercent != null ? requiredNumber(body.discountPercent, "Discount percent") : 0,
      tipCents: body.tipCents != null ? Math.round(requiredNumber(body.tipCents, "Tip")) : 0,
      customerEmail: optionalString(body.customerEmail, "Customer email", 120),
      notes: optionalString(body.notes, "Notes", 240),
      orderType: body.orderType,
      cashierEmployeeId: viewer.employeeId,
    });

    const origin = appOrigin(request);
    try {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          client_reference_id: String(sale.id),
          customer_email: sale.customerEmail || undefined,
          success_url: `${origin}/pos?card=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/pos?card=cancel`,
          integration_identifier: checkoutIntegrationIdentifier(),
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: sale.totalCents,
                product_data: {
                  name: `Receipt ${sale.receiptNumber}`,
                  description: `${viewer.companyName} · Merchant of Record sale`,
                },
              },
            },
          ],
          metadata: {
            kind: "pos_card_sale",
            companyId: String(viewer.companyId),
            saleId: String(sale.id),
          },
          payment_intent_data: {
            metadata: {
              kind: "pos_card_sale",
              companyId: String(viewer.companyId),
              saleId: String(sale.id),
            },
          },
        },
        { stripeAccount: company.posStripeAccountId },
      );
      if (!session.url) throw new HttpError(502, "Stripe did not return a checkout page.");
      await attachCheckoutSession(viewer.companyId, sale.id, session.id);
      return viewerJson({ url: session.url, sessionId: session.id, saleId: sale.id, paymentIntentId: stripeId(session.payment_intent) });
    } catch (error) {
      logStripeError("POS card checkout failed", error);
      if (isStripeError(error)) {
        const message = error.message.toLowerCase();
        if (message.includes("connect")) {
          throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
        }
        throw new HttpError(502, "Could not start the Stripe card payment. Cash sales still work.");
      }
      throw error;
    }
  });
}
