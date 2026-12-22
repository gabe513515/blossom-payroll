import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import {
  companyHasPaidAccess,
  saveSubscription,
  stripeId,
  subscriptionPeriodEnd,
} from "./billing";
import { planByTier, type Plan } from "./plans";
import { HttpError } from "./validate";

/** Stripe SaaS tax code for business use. Required when Managed Payments is on. */
export const SAAS_BUSINESS_TAX_CODE = "txcd_10103001";

export type CheckoutUiMode = "embedded" | "hosted";

export type CheckoutSessionInput = {
  origin: string;
  customerId: string;
  companyId: number;
  plan: Plan;
  unitAmount: number;
  customPrice: boolean;
  customPricingNote: string;
  coupon: string | null;
  uiMode: CheckoutUiMode;
};

export function checkoutIntegrationIdentifier(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const bytes = randomBytes(8);
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `blossom-payroll-checkout-${suffix}`;
}

export function checkoutSessionCreateParams(
  input: CheckoutSessionInput,
): Stripe.Checkout.SessionCreateParams {
  const embedded = input.uiMode === "embedded";
  const successPath = `${input.origin}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  return {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: String(input.companyId),
    managed_payments: { enabled: false },
    integration_identifier: checkoutIntegrationIdentifier(),
    ...(embedded
      ? {
          ui_mode: "embedded_page" as const,
          return_url: successPath,
        }
      : {
          ui_mode: "hosted_page" as const,
          success_url: successPath,
          cancel_url: `${input.origin}/billing?checkout=cancel`,
        }),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: input.unitAmount,
          recurring: { interval: "month" },
          product_data: {
            name: input.customPrice
              ? `Blossom Payroll ${input.plan.name} custom price`
              : `Blossom Payroll ${input.plan.name}`,
            description: input.customPrice
              ? input.customPricingNote || "Custom monthly price set by Blossom Payroll."
              : input.plan.summary,
            tax_code: SAAS_BUSINESS_TAX_CODE,
          },
        },
      },
    ],
    metadata: {
      companyId: String(input.companyId),
      planTier: input.plan.tier,
    },
    subscription_data: {
      metadata: {
        companyId: String(input.companyId),
        planTier: input.plan.tier,
      },
    },
    ...(input.coupon ? { discounts: [{ coupon: input.coupon }] } : { allow_promotion_codes: true }),
  };
}

export function isStripeError(error: unknown): error is Stripe.errors.StripeError {
  return error instanceof Stripe.errors.StripeError;
}

export function logStripeError(scope: string, error: unknown): void {
  if (isStripeError(error)) {
    console.error(scope, {
      status: error.statusCode ?? null,
      type: error.type,
      message: error.message,
      code: error.code ?? null,
    });
    return;
  }
  console.error(scope, error instanceof Error ? error.message : "Unknown error");
}

export function stripeCheckoutUserMessage(): string {
  return "Could not start Stripe Checkout. Try again, or contact support if this continues.";
}

export function stripeConfirmUserMessage(): string {
  return "Could not confirm the Stripe payment. Refresh Billing, or contact support if payroll stays locked.";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fulfillPaidCheckoutSession(input: {
  stripe: Stripe;
  sessionId: string;
  companyId: number;
}): Promise<{ paid: boolean; status: string | null; paymentStatus: string | null }> {
  let session = await input.stripe.checkout.sessions.retrieve(input.sessionId, {
    expand: ["subscription"],
  });
  const sessionCompanyId = Number(session.metadata?.companyId || session.client_reference_id);
  if (sessionCompanyId !== input.companyId) {
    throw new HttpError(403, "That checkout session does not belong to this company.");
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const paid =
      session.status === "complete" &&
      (session.payment_status === "paid" || session.payment_status === "no_payment_required");
    if (!paid) {
      return {
        paid: false,
        status: session.status,
        paymentStatus: session.payment_status,
      };
    }

    const subscriptionId = stripeId(session.subscription);
    if (subscriptionId) {
      const subscription = await input.stripe.subscriptions.retrieve(subscriptionId);
      await saveSubscription({
        companyId: input.companyId,
        customerId: stripeId(session.customer) ?? stripeId(subscription.customer),
        subscriptionId: subscription.id,
        planTier:
          session.metadata?.planTier && planByTier(session.metadata.planTier)
            ? session.metadata.planTier
            : subscription.metadata.planTier,
        status: subscription.status,
        periodEnd: subscriptionPeriodEnd(subscription),
      });
      const unlocked = await companyHasPaidAccess(input.companyId);
      if (unlocked || attempt === 3) {
        return {
          paid: unlocked,
          status: subscription.status,
          paymentStatus: session.payment_status,
        };
      }
    }

    await sleep(400);
    session = await input.stripe.checkout.sessions.retrieve(input.sessionId, {
      expand: ["subscription"],
    });
  }

  throw new HttpError(402, "Stripe has not created the subscription yet.");
}
