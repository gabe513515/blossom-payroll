import { requireOwner, viewerJson } from "@/lib/access";
import {
  ensurePromoCoupon,
  readCompanyBilling,
  saveStripeCustomer,
  stripeCheckoutReady,
  stripeClient,
  stripePublishableKey,
  unlockCompanyComplimentary,
} from "@/lib/billing";
import {
  checkoutSessionCreateParams,
  isStripeError,
  logStripeError,
  stripeCheckoutUserMessage,
  type CheckoutUiMode,
} from "@/lib/checkout";
import { planByTier } from "@/lib/plans";
import { lookupPromoCode } from "@/lib/promo";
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

    const promo = await lookupPromoCode(body.promoCode);
    if (promo && promo.percentOff >= 100) {
      await unlockCompanyComplimentary({
        companyId: owner.companyId,
        planTier: plan.tier,
        note: promo.note || "Founder complimentary full-access promo code",
      });
      return viewerJson({ unlocked: true, planTier: plan.tier, promoCode: promo.code });
    }

    if (!stripeCheckoutReady()) {
      throw new HttpError(
        503,
        "Billing is not configured. Contact support or add STRIPE_SECRET_KEY before this company can open payroll.",
      );
    }
    const stripe = stripeClient();
    if (!stripe) {
      throw new HttpError(
        503,
        "Billing is not configured. Contact support or add STRIPE_SECRET_KEY before this company can open payroll.",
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

    const customPrice = billing.customMonthlyPriceCents != null;
    const checkoutPromo = customPrice ? null : promo;
    const coupon = checkoutPromo
      ? await ensurePromoCoupon(stripe, checkoutPromo.code, checkoutPromo.percentOff, checkoutPromo.duration)
      : null;
    const unitAmount = billing.customMonthlyPriceCents ?? Math.round(plan.monthlyPrice * 100);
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
