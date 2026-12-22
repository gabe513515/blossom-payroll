import { viewerJson } from "@/lib/access";
import { stripeClient, stripeId } from "@/lib/billing";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { readPosCompany } from "@/lib/pos-billing";
import { completePendingCardSale, getPosSaleByCheckoutSession } from "@/lib/pos";
import { HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
    if (!sessionId) throw new HttpError(400, "Checkout session is required.");
    const company = await readPosCompany(viewer.companyId);
    if (!company.posStripeAccountId) throw new HttpError(400, "This company is not connected to Stripe.");
    const stripe = stripeClient();
    if (!stripe) throw new HttpError(503, "Stripe is not configured.");
    const session = await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: company.posStripeAccountId });
    if (session.metadata?.kind !== "pos_card_sale") throw new HttpError(400, "That checkout session is not a POS sale.");
    if (Number(session.metadata.companyId) !== viewer.companyId) {
      throw new HttpError(403, "That checkout session does not belong to this company.");
    }
    const sale = await getPosSaleByCheckoutSession(viewer.companyId, sessionId);
    if (!sale) throw new HttpError(404, "That pending sale was not found.");
    const paid = session.status === "complete" && session.payment_status === "paid";
    if (!paid) return viewerJson({ paid: false, sale });
    const completed = await completePendingCardSale({
      companyId: viewer.companyId,
      saleId: sale.id,
      paymentIntentId: stripeId(session.payment_intent),
      checkoutSessionId: session.id,
    });
    return viewerJson({ paid: true, sale: completed });
  });
}
