import { requireOwner, viewerJson } from "@/lib/access";
import {
  companyHasPaidAccess,
  saveSubscription,
  stripeClient,
  stripeId,
  subscriptionPeriodEnd,
} from "@/lib/billing";
import { planByTier } from "@/lib/plans";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
    if (!sessionId) throw new HttpError(400, "Checkout session is required.");
    const stripe = stripeClient();
    if (!stripe) {
      throw new HttpError(503, "Billing is not configured. Contact support or add STRIPE_SECRET_KEY.");
    }
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const companyId = Number(session.metadata?.companyId || session.client_reference_id);
    if (companyId !== owner.companyId) throw new HttpError(403, "That checkout session does not belong to this company.");
    if (session.status !== "complete" || (session.payment_status !== "paid" && session.payment_status !== "no_payment_required")) {
      return viewerJson({
        paid: false,
        status: session.status,
        paymentStatus: session.payment_status,
      });
    }
    const subscriptionId = stripeId(session.subscription);
    if (!subscriptionId) throw new HttpError(402, "Stripe has not created the subscription yet.");
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    await saveSubscription({
      companyId: owner.companyId,
      customerId: stripeId(session.customer) ?? stripeId(subscription.customer),
      subscriptionId: subscription.id,
      planTier: session.metadata?.planTier && planByTier(session.metadata.planTier) ? session.metadata.planTier : subscription.metadata.planTier,
      status: subscription.status,
      periodEnd: subscriptionPeriodEnd(subscription),
    });
    return viewerJson({
      paid: await companyHasPaidAccess(owner.companyId),
      status: subscription.status,
    });
  } catch (error) {
    return jsonError(error);
  }
}
