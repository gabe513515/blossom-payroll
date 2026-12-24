import { requireOwner, viewerJson } from "@/lib/access";
import {
  complimentaryUnlockFromPromo,
  ensurePromoCoupon,
  ensureStripePromotionCodes,
  readCompanyBilling,
  saveStripeCustomer,
  stripeCheckoutReady,
  stripeClient,
  stripePublishableKey,
  BILLING_UNAVAILABLE_MESSAGE,
} from "@/lib/billing";
import {
  checkoutSessionCreateParams,
  isStripeError,
  logStripeError,
  stripeCheckoutUserMessage,
  type CheckoutUiMode,
} from "@/lib/checkout";
import { parseBillingInterval, unitAmountForInterval } from "@/lib/billing-interval";
import { planByTier } from "@/lib/plans";
import { companyHasPosAccess, readPosCompany } from "@/lib/pos-billing";
import {
  FIRST_MONTH_ANNUAL_MESSAGE,
  hasMonthlyOnlyPromoCodes,
  isComplimentaryPromo,
  listActivePromoCodes,
  lookupPromoCode,
  promoBlockedForInterval,
} from "@/lib/promo";
import { accountKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin } from "@/lib/session";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function requestedUiMode(value: unknown, publishableKeyConfigured: boolean): CheckoutUiMode {
  if (value === "hosted") return "hosted";
  if (value === "embedded" && publishableKeyConfigured) return "embedded";
  return publishableKeyConfigured ? "embedded" : "hosted";
}

export async function POST(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    if (!(await rateLimit(accountKey("billing-checkout", owner.email), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many checkout attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const plan = typeof body.planTier === "string" ? planByTier(body.planTier) : null;
    if (!plan) throw new HttpError(400, "Choose Starter, Growth, or Scale.");

    const billing = await readCompanyBilling(owner.companyId);
    if (billing.subscriptionStatus === "active" || billing.subscriptionStatus === "trialing") {
      throw new HttpError(409, "This company already has a subscription. Use Manage billing to change or cancel it.");
    }

    const interval = parseBillingInterval(body.interval);
    const posCompany = await readPosCompany(owner.companyId);
    const includePos = body.includePos === true && !companyHasPosAccess(posCompany);

    const promo = await lookupPromoCode(body.promoCode);
    if (promo && promoBlockedForInterval(promo, interval)) {
      throw new HttpError(400, FIRST_MONTH_ANNUAL_MESSAGE);
    }

    if (promo && isComplimentaryPromo(promo)) {
      await complimentaryUnlockFromPromo({
        companyId: owner.companyId,
        planTier: plan.tier,
        promo,
      });
      return viewerJson({ unlocked: true, planTier: plan.tier, promoCode: promo.code, posUnlocked: true });
    }

    if (!stripeCheckoutReady()) {
      throw new HttpError(
        503,
        BILLING_UNAVAILABLE_MESSAGE,
      );
    }
    const stripe = stripeClient();
    if (!stripe) {
      throw new HttpError(
        503,
        BILLING_UNAVAILABLE_MESSAGE,
      );
    }

    let customerId = billing.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: owner.email || undefined,
        name: owner.companyName || undefined,
        metadata: { companyId: String(owner.companyId) },
      });
      customerId = customer.id;
      await saveStripeCustomer(owner.companyId, customerId);
    }

    await ensureStripePromotionCodes(stripe);
    const customPrice = billing.customMonthlyPriceCents != null;
    const coupon = promo
      ? await ensurePromoCoupon(stripe, promo.code, promo.percentOff, promo.duration)
      : null;
    const monthlyAmount = billing.customMonthlyPriceCents ?? Math.round(plan.monthlyPrice * 100);
    const unitAmount = unitAmountForInterval(monthlyAmount, interval);
    const origin = appOrigin(request);
    const uiMode = requestedUiMode(body.uiMode, stripePublishableKey() !== "");
    const session = await stripe.checkout.sessions.create(
      checkoutSessionCreateParams({
        origin,
        customerId,
        companyId: owner.companyId,
        plan,
        unitAmount,
        customPrice,
        customPricingNote: billing.customPricingNote,
        coupon,
        uiMode,
        interval,
        includePos,
        blockPromotionCodeEntry: interval !== "month" && hasMonthlyOnlyPromoCodes(await listActivePromoCodes()),
      }),
    );
    if (uiMode === "embedded") {
      if (!session.client_secret) throw new HttpError(502, "Stripe did not return an embedded checkout session.");
      return viewerJson({
        clientSecret: session.client_secret,
        publishableKey: stripePublishableKey(),
        sessionId: session.id,
      });
    }
    if (!session.url) throw new HttpError(502, "Stripe did not return a checkout page.");
    return viewerJson({ url: session.url, sessionId: session.id });
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error);
    logStripeError("Stripe checkout session failed", error);
    if (isStripeError(error)) {
      return Response.json({ error: stripeCheckoutUserMessage() }, { status: 502 });
    }
    return jsonError(error);
  }
}
