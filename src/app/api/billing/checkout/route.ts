import { requireOwner, viewerJson } from "@/lib/access";
import {
  ensurePromoCoupon,
  readCompanyBilling,
  saveStripeCustomer,
  stripeCheckoutReady,
  stripeClient,
  stripePublishableKey,
} from "@/lib/billing";
import { planByTier } from "@/lib/plans";
import { lookupPromoCode } from "@/lib/promo";
import { accountKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin } from "@/lib/session";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    if (!(await rateLimit(accountKey("billing-checkout", owner.email), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many checkout attempts. Try again later.");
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
    const body = asRecord(await request.json());
    const plan = typeof body.planTier === "string" ? planByTier(body.planTier) : null;
    if (!plan) throw new HttpError(400, "Choose Starter, Growth, or Scale.");

    const billing = await readCompanyBilling(owner.companyId);
    if (billing.subscriptionStatus === "active" || billing.subscriptionStatus === "trialing") {
      throw new HttpError(409, "This company already has a subscription. Use Manage billing to change or cancel it.");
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
    const promo = customPrice ? null : await lookupPromoCode(body.promoCode);
    const coupon = promo ? await ensurePromoCoupon(stripe, promo.code, promo.percentOff) : null;
    const unitAmount = billing.customMonthlyPriceCents ?? Math.round(plan.monthlyPrice * 100);
    const origin = appOrigin(request);
    const embedded = body.uiMode === "embedded" && stripePublishableKey() !== "";
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: String(owner.companyId),
      ...(embedded
        ? {
            ui_mode: "embedded" as const,
            return_url: `${origin}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          }
        : {
            success_url: `${origin}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${origin}/billing?checkout=cancel`,
          }),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: unitAmount,
            recurring: { interval: "month" },
            product_data: {
              name: customPrice ? `Blossom Payroll ${plan.name} custom price` : `Blossom Payroll ${plan.name}`,
              description: customPrice
                ? billing.customPricingNote || "Custom monthly price set by Blossom Payroll."
                : plan.summary,
            },
          },
        },
      ],
      metadata: {
        companyId: String(owner.companyId),
        planTier: plan.tier,
      },
      subscription_data: {
        metadata: {
          companyId: String(owner.companyId),
          planTier: plan.tier,
        },
      },
      ...(coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }),
    });
    if (embedded) {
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
    return jsonError(error);
  }
}
