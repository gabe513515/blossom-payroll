import type Stripe from "stripe";
import {
  companyIdForCustomer,
  recordBillingDates,
  saveSubscription,
  stripeClient,
  stripeId,
  stripeWebhookSecret,
  subscriptionPeriodEnd,
} from "@/lib/billing";
import { planByTier } from "@/lib/plans";
import {
  checkoutIncludesPos,
  checkoutIntervalFromMetadata,
  checkoutSessionPaymentComplete,
  fulfillBundledPosAddon,
  unlockComplimentaryCheckoutPromo,
} from "@/lib/checkout";
import { companyIdForPosSubscription, savePosSubscription, unlockPosAddon } from "@/lib/pos-billing";
import { companyIdForConnectAccount, saveConnectFlags } from "@/lib/pos-connect";
import { completePendingCardSale, getPosSaleByCheckoutSession, getPosSaleByPaymentIntent } from "@/lib/pos";
import { readPosCompany } from "@/lib/pos-billing";
import { sendWelcomeEmailOnce } from "@/lib/welcome-email";
import { sendFailedPaymentRecoveryEmail } from "@/lib/payment-recovery-mail";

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
  const interval = checkoutIntervalFromMetadata(subscription.metadata);
  if (subscription.metadata.addon === "pos") {
    const metadataCompany = Number(subscription.metadata.companyId);
    await savePosSubscription({
      companyId:
        companyId ??
        (Number.isInteger(metadataCompany) && metadataCompany > 0 ? metadataCompany : null) ??
        (await companyIdForPosSubscription(subscription.id)),
      subscriptionId: subscription.id,
      status: subscription.status,
      billingInterval: interval,
    });
    return;
  }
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
    billingInterval: interval,
  });
  await recordBillingDates({
    companyId: resolvedCompany,
    customerId,
    subscriptionId: subscription.id,
    status: subscription.status,
  });
  if (checkoutIncludesPos(subscription.metadata) && resolvedCompany) {
    await savePosSubscription({
      companyId: resolvedCompany,
      subscriptionId: subscription.id,
      status: subscription.status,
      billingInterval: persistPosInterval(subscription.metadata),
    });
  }
}

function persistPosInterval(metadata: Stripe.Metadata | null | undefined): string {
  return metadata?.pos_interval || metadata?.interval || "month";
}

async function fulfillPosCardSale(stripe: Stripe, session: Stripe.Checkout.Session, accountId: string | null) {
  const companyId = Number(session.metadata?.companyId);
  if (!Number.isInteger(companyId) || companyId <= 0) return;
  const company = await readPosCompany(companyId);
  const connected = accountId || company.posStripeAccountId;
  const paid = session.status === "complete" && session.payment_status === "paid";
  if (!paid) return;
  const sale =
    (await getPosSaleByCheckoutSession(companyId, session.id)) ??
    (session.metadata?.saleId ? await getPosSaleByCheckoutSession(companyId, session.id) : null);
  if (!sale) return;
  await completePendingCardSale({
    companyId,
    saleId: sale.id,
    paymentIntentId: stripeId(session.payment_intent),
    checkoutSessionId: session.id,
  });
  void connected;
  void stripe;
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
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      let session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.kind === "pos_card_sale") {
        if (event.account) {
          session = await stripe.checkout.sessions.retrieve(session.id, {}, { stripeAccount: event.account });
        }
        await fulfillPosCardSale(stripe, session, event.account ?? null);
      } else if (session.mode === "subscription") {
        session = await stripe.checkout.sessions.retrieve(session.id, {
          expand: ["subscription", "discounts.promotion_code"],
        });
        const paymentReady =
          checkoutSessionPaymentComplete(session) ||
          (session.status === "complete" && session.payment_status !== "unpaid");
        if (paymentReady) {
          const subscriptionId = stripeId(session.subscription);
          const companyId = Number(session.metadata?.companyId || session.client_reference_id);
          const resolvedCompany = Number.isInteger(companyId) && companyId > 0 ? companyId : null;
          if (subscriptionId) {
            if (session.metadata?.addon === "pos") {
              await savePosSubscription({
                companyId: resolvedCompany,
                subscriptionId,
                status: "active",
                billingInterval: persistPosInterval(session.metadata),
              });
            } else {
              await persistSubscription(
                stripe,
                subscriptionId,
                resolvedCompany,
                session.metadata?.planTier ?? null,
              );
            }
          }
          if (resolvedCompany) {
            if (session.metadata?.addon !== "pos") {
              await sendWelcomeEmailOnce(resolvedCompany);
            }
            await unlockComplimentaryCheckoutPromo({
              stripe,
              session,
              companyId: resolvedCompany,
            });
            if (session.metadata?.addon === "pos" && session.payment_status === "no_payment_required") {
              await unlockPosAddon(resolvedCompany, "Complimentary POS access");
            }
            if (checkoutIncludesPos(session.metadata)) {
              await fulfillBundledPosAddon({
                companyId: resolvedCompany,
                subscriptionId,
                status: "active",
                metadata: session.metadata,
                paymentStatus: session.payment_status,
              });
            }
          }
        }
      }
    }

    if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object as Stripe.PaymentIntent;
      if (intent.metadata?.kind === "pos_terminal_sale") {
        const companyId = Number(intent.metadata.companyId);
        if (Number.isInteger(companyId) && companyId > 0) {
          const sale = await getPosSaleByPaymentIntent(companyId, intent.id);
          if (sale) {
            await completePendingCardSale({
              companyId,
              saleId: sale.id,
              paymentIntentId: intent.id,
              checkoutSessionId: null,
            });
          }
        }
      }
    }

    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : subscription.status;
      const interval = checkoutIntervalFromMetadata(subscription.metadata);
      if (subscription.metadata.addon === "pos") {
        const companyId = Number(subscription.metadata.companyId);
        await savePosSubscription({
          companyId:
            (Number.isInteger(companyId) && companyId > 0 ? companyId : null) ??
            (await companyIdForPosSubscription(subscription.id)),
          subscriptionId: subscription.id,
          status,
          billingInterval: interval,
        });
      } else {
        const customerId = stripeId(subscription.customer);
        const companyId = Number(subscription.metadata.companyId);
        const resolvedCompany =
          (Number.isInteger(companyId) && companyId > 0 ? companyId : null) ??
          (customerId ? await companyIdForCustomer(customerId) : null);
        await saveSubscription({
          companyId: resolvedCompany,
          customerId,
          subscriptionId: subscription.id,
          planTier: subscription.metadata.planTier ?? null,
          status,
          periodEnd: subscriptionPeriodEnd(subscription),
          billingInterval: interval,
        });
        await recordBillingDates({
          companyId: resolvedCompany,
          customerId,
          subscriptionId: subscription.id,
          status,
          at: event.created ? new Date(event.created * 1000) : new Date(),
        });
        if (checkoutIncludesPos(subscription.metadata) || (await companyIdForPosSubscription(subscription.id))) {
          await savePosSubscription({
            companyId: resolvedCompany ?? (await companyIdForPosSubscription(subscription.id)),
            subscriptionId: subscription.id,
            status,
            billingInterval: persistPosInterval(subscription.metadata),
          });
        }
      }
    }

    if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = stripeId(invoice.customer);
      if (customerId && (invoice.amount_paid ?? 0) > 0) {
        await recordBillingDates({ customerId, status: "active" }).catch(() => null);
      }
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = stripeId(invoice.customer);
      const companyId = customerId ? await companyIdForCustomer(customerId) : null;
      if (customerId || companyId) {
        const failedAt = event.created ? new Date(event.created * 1000) : new Date();
        await recordBillingDates({ companyId, customerId, status: "past_due", at: failedAt }).catch((err) => {
          console.error("Could not record past-due date", err instanceof Error ? err.message.slice(0, 180) : "unknown");
        });
      }
      await sendFailedPaymentRecoveryEmail({
        invoiceId: invoice.id,
        to: invoice.customer_email ?? null,
        companyId,
        amountDueCents: invoice.amount_due ?? null,
      }).catch((err) => {
        console.error("Failed-payment recovery email error", err instanceof Error ? err.message.slice(0, 180) : "unknown");
      });
    }

    if (event.type === "account.updated") {
      const account = event.data.object as Stripe.Account;
      const companyId = await companyIdForConnectAccount(account.id);
      if (companyId) {
        await saveConnectFlags({
          companyId,
          accountId: account.id,
          chargesEnabled: Boolean(account.charges_enabled),
          payoutsEnabled: Boolean(account.payouts_enabled),
        });
      }
    }

    return json({ received: true }, 200);
  } catch (error) {
    console.error(error);
    return json({ error: "Could not save the Stripe subscription update." }, 500);
  }
}
