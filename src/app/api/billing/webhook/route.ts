import type Stripe from "stripe";
import {
  companyIdForCustomer,
  saveSubscription,
  stripeClient,
  stripeId,
  stripeWebhookSecret,
  subscriptionPeriodEnd,
} from "@/lib/billing";
import { planByTier } from "@/lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

async function persistSubscription(
  stripe: Stripe,
  subscriptionId: string,
  companyId: number | null,
  planTier: string | null,
) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = stripeId(subscription.customer);
  const metadataCompany = Number(subscription.metadata.companyId);
  const resolvedCompany =
    companyId ??
    (Number.isInteger(metadataCompany) && metadataCompany > 0 ? metadataCompany : null) ??
    (customerId ? await companyIdForCustomer(customerId) : null);
  const tier = planTier || subscription.metadata.planTier || null;
  await saveSubscription({
    companyId: resolvedCompany,
    customerId,
    subscriptionId: subscription.id,
    planTier: tier && planByTier(tier) ? tier : null,
    status: subscription.status,
    periodEnd: subscriptionPeriodEnd(subscription),
  });
}

export async function POST(request: Request) {
  const webhookSecret = stripeWebhookSecret();
  const stripe = stripeClient();
  if (!webhookSecret || !stripe) {
    return json({ error: "Stripe webhook is not configured." }, 503);
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return json({ error: "Missing Stripe signature." }, 400);

  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch {
    return json({ error: "Stripe signature could not be verified." }, 400);
  }

  try {
    if (event.type === "checkout.session.completed") {
      let session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === "subscription") {
        let subscriptionId = stripeId(session.subscription);
        if (!subscriptionId) {
          session = await stripe.checkout.sessions.retrieve(session.id);
          subscriptionId = stripeId(session.subscription);
        }
        const companyId = Number(session.metadata?.companyId || session.client_reference_id);
        if (subscriptionId) {
          await persistSubscription(
            stripe,
            subscriptionId,
            Number.isInteger(companyId) && companyId > 0 ? companyId : null,
            session.metadata?.planTier ?? null,
          );
        }
      }
    }

    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const customerId = stripeId(subscription.customer);
      const companyId = Number(subscription.metadata.companyId);
      await saveSubscription({
        companyId:
          (Number.isInteger(companyId) && companyId > 0 ? companyId : null) ??
          (customerId ? await companyIdForCustomer(customerId) : null),
        customerId,
        subscriptionId: subscription.id,
        planTier: subscription.metadata.planTier ?? null,
        status: event.type === "customer.subscription.deleted" ? "canceled" : subscription.status,
        periodEnd: subscriptionPeriodEnd(subscription),
      });
    }

    return json({ received: true }, 200);
  } catch (error) {
    console.error(error);
    return json({ error: "Could not save the Stripe subscription update." }, 500);
  }
}
