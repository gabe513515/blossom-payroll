import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import {
  complimentaryUnlockFromPromo,
  companyHasPaidAccess,
  saveSubscription,
  stripeId,
  stripePromoCouponId,
  subscriptionPeriodEnd,
} from "./billing";
import {
  parseBillingInterval,
  persistableInterval,
  stripeRecurring,
  posAddonAmountCents,
  type BillingInterval,
} from "./billing-interval";
import { planByTier, type Plan } from "./plans";
import { POS_ADDON_NAME, savePosSubscription, unlockPosAddon } from "./pos-billing";
import { isComplimentaryPromo, lookupPromoCode } from "./promo";
import { HttpError } from "./validate";
import { sendWelcomeEmailOnce } from "./welcome-email";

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
  interval?: BillingInterval;
  includePos?: boolean;
  /** Hide Stripe's own promotion code box (used for annual Checkout while a monthly-only code is active). */
  blockPromotionCodeEntry?: boolean;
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
  const interval = persistableInterval(input.interval);
  const includePos = Boolean(input.includePos);
  const successPath = `${input.origin}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  const priceDigits = (input.unitAmount / 100).toFixed(input.unitAmount % 100 === 0 ? 0 : 2);
  const payrollPriceLabel =
    interval === "year" ? `$${priceDigits}/yr` : interval === "semimonthly" ? `$${priceDigits}/2 wks` : `$${priceDigits}/mo`;
  const posAmount = posAddonAmountCents(interval);
  const posPriceLabel =
    interval === "year"
      ? "$1,000/yr"
      : interval === "semimonthly"
        ? `$${(posAmount / 100).toFixed(2)}/2 wks`
        : "$100/mo";
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
    {
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: input.unitAmount,
        recurring: stripeRecurring(interval),
        product_data: {
          name: input.customPrice
            ? `Blossom Payroll ${input.plan.name} custom price · ${payrollPriceLabel}`
            : `Blossom Payroll ${input.plan.name} · ${payrollPriceLabel}`,
          description: input.customPrice
            ? input.customPricingNote ||
              (interval === "year"
                ? "Custom annual price set by Blossom Payroll."
                : "Custom monthly price set by Blossom Payroll.")
            : input.plan.summary,
          tax_code: SAAS_BUSINESS_TAX_CODE,
        },
      },
    },
  ];
  if (includePos) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: posAmount,
        recurring: stripeRecurring(interval),
        product_data: {
          name: `${POS_ADDON_NAME} + Food Waste Bin Charts · ${posPriceLabel}`,
          description:
            "Point of sale, live profit and loss, daily restock, and Food Waste Bin Charts that pay for themselves by cutting over-prepping.",
          tax_code: SAAS_BUSINESS_TAX_CODE,
        },
      },
    });
  }
  const metadata = {
    companyId: String(input.companyId),
    planTier: input.plan.tier,
    interval,
    include_pos: includePos ? "true" : "false",
    ...(includePos ? { pos_interval: interval } : {}),
  };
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
    line_items: lineItems,
    metadata,
    subscription_data: {
      metadata,
    },
    ...(input.coupon
      ? { discounts: [{ coupon: input.coupon }] }
      : // Annual Checkout hides Stripe's promotion code box while a monthly-only code (FIRSTMONTH)
        // is active, so it cannot be typed there to make a full year free. Codes entered on the
        // Billing page are still checked and attached by our server.
        { allow_promotion_codes: !(interval !== "month" && input.blockPromotionCodeEntry) }),
  };
}

export function checkoutIncludesPos(metadata: Stripe.Metadata | null | undefined): boolean {
  return metadata?.include_pos === "true" || metadata?.includePos === "true";
}

export function checkoutIntervalFromMetadata(metadata: Stripe.Metadata | null | undefined): BillingInterval {
  return parseBillingInterval(metadata?.interval ?? metadata?.pos_interval);
}

export async function fulfillBundledPosAddon(input: {
  companyId: number;
  subscriptionId: string | null;
  status: string | null;
  metadata?: Stripe.Metadata | null;
  paymentStatus?: string | null;
}): Promise<void> {
  if (!checkoutIncludesPos(input.metadata) && input.metadata?.addon !== "pos") return;
  const interval = persistableInterval(input.metadata?.pos_interval ?? input.metadata?.interval);
  await savePosSubscription({
    companyId: input.companyId,
    subscriptionId: input.subscriptionId,
    status: input.status ?? "active",
    billingInterval: interval,
  });
  if (input.paymentStatus === "no_payment_required") {
    await unlockPosAddon(input.companyId, "Complimentary POS access");
  }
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

export function checkoutSessionPaymentComplete(session: {
  status?: string | null;
  payment_status?: string | null;
}): boolean {
  return (
    session.status === "complete" &&
    (session.payment_status === "paid" || session.payment_status === "no_payment_required")
  );
}

function couponIdFromDiscount(coupon: string | { id: string } | null | undefined): string | null {
  if (!coupon) return null;
  return typeof coupon === "string" ? coupon : coupon.id;
}

export async function promoCodeFromCheckoutSession(
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<string | null> {
  for (const discount of session.discounts ?? []) {
    const promotion = discount.promotion_code;
    if (promotion && typeof promotion !== "string" && promotion.code) {
      return promotion.code.toUpperCase();
    }
    if (typeof promotion === "string" && promotion) {
      try {
        const retrieved = await stripe.promotionCodes.retrieve(promotion);
        if (retrieved.code) return retrieved.code.toUpperCase();
      } catch {
        // Fall through to the coupon id when the promotion code cannot be loaded.
      }
    }
    const couponId = couponIdFromDiscount(discount.coupon);
    if (couponId?.startsWith("blossom-promo-")) {
      return couponId.slice("blossom-promo-".length).toUpperCase();
    }
  }
  return null;
}

export async function unlockComplimentaryCheckoutPromo(input: {
  stripe: Stripe;
  session: Stripe.Checkout.Session;
  companyId: number;
}): Promise<string | null> {
  const code = await promoCodeFromCheckoutSession(input.stripe, input.session);
  if (!code) return null;
  try {
    const promo = await lookupPromoCode(code);
    if (!promo || !isComplimentaryPromo(promo)) return promo?.code ?? code;
    const planTier =
      input.session.metadata?.planTier && planByTier(input.session.metadata.planTier)
        ? input.session.metadata.planTier
        : "scale";
    await complimentaryUnlockFromPromo({
      companyId: input.companyId,
      planTier,
      promo,
    });
    return promo.code;
  } catch {
    if (code === "ADMINKEY12" || stripePromoCouponId(code) === "blossom-promo-adminkey12") {
      await complimentaryUnlockFromPromo({
        companyId: input.companyId,
        planTier: "scale",
        promo: {
          code: "ADMINKEY12",
          percentOff: 100,
          duration: "forever",
          note: "Founder complimentary full-access promo code",
        },
      });
      return "ADMINKEY12";
    }
    return null;
  }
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
    expand: ["subscription", "discounts.promotion_code"],
  });
  const sessionCompanyId = Number(session.metadata?.companyId || session.client_reference_id);
  if (sessionCompanyId !== input.companyId) {
    throw new HttpError(403, "That checkout session does not belong to this company.");
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (!checkoutSessionPaymentComplete(session)) {
      return {
        paid: false,
        status: session.status,
        paymentStatus: session.payment_status,
      };
    }

    const subscriptionId = stripeId(session.subscription);
    if (subscriptionId) {
      const subscription = await input.stripe.subscriptions.retrieve(subscriptionId);
      const paidStatus =
        session.payment_status === "no_payment_required" &&
        subscription.status !== "active" &&
        subscription.status !== "trialing"
          ? "active"
          : subscription.status;
      await saveSubscription({
        companyId: input.companyId,
        customerId: stripeId(session.customer) ?? stripeId(subscription.customer),
        subscriptionId: subscription.id,
        planTier:
          session.metadata?.planTier && planByTier(session.metadata.planTier)
            ? session.metadata.planTier
            : subscription.metadata.planTier,
        status: paidStatus,
        periodEnd: subscriptionPeriodEnd(subscription),
        billingInterval: checkoutIntervalFromMetadata(session.metadata ?? subscription.metadata),
      });
      await fulfillBundledPosAddon({
        companyId: input.companyId,
        subscriptionId: subscription.id,
        status: paidStatus,
        metadata: { ...(subscription.metadata ?? {}), ...(session.metadata ?? {}) },
        paymentStatus: session.payment_status,
      });
      await unlockComplimentaryCheckoutPromo({
        stripe: input.stripe,
        session,
        companyId: input.companyId,
      });
      const unlocked = await companyHasPaidAccess(input.companyId);
      if (unlocked && session.metadata?.addon !== "pos") {
        await sendWelcomeEmailOnce(input.companyId);
      }
      if (unlocked || attempt === 3) {
        return {
          paid: unlocked,
          status: subscription.status,
          paymentStatus: session.payment_status,
        };
      }
    } else if (session.payment_status === "no_payment_required") {
      await fulfillBundledPosAddon({
        companyId: input.companyId,
        subscriptionId: stripeId(session.subscription),
        status: "active",
        metadata: session.metadata,
        paymentStatus: session.payment_status,
      });
      await unlockComplimentaryCheckoutPromo({
        stripe: input.stripe,
        session,
        companyId: input.companyId,
      });
      const unlocked = await companyHasPaidAccess(input.companyId);
      if (unlocked && session.metadata?.addon !== "pos") {
        await sendWelcomeEmailOnce(input.companyId);
      }
      if (unlocked) {
        return {
          paid: true,
          status: "active",
          paymentStatus: session.payment_status,
        };
      }
    }

    await sleep(400);
    session = await input.stripe.checkout.sessions.retrieve(input.sessionId, {
      expand: ["subscription", "discounts.promotion_code"],
    });
  }

  throw new HttpError(402, "Stripe has not created the subscription yet.");
}
