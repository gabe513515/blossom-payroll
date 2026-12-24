import { requireOwner, viewerJson } from "@/lib/access";
import {
  complimentaryUnlockFromPromo,
  ensurePromoCoupon,
  ensureStripePromotionCodes,
  readCompanyBilling,
  saveStripeCustomer,
  stripeCheckoutReady,
  stripeClient,
  stripeId,
  stripePublishableKey,
  BILLING_UNAVAILABLE_MESSAGE,
} from "@/lib/billing";
import {
  checkoutSessionPaymentComplete,
  isStripeError,
  logStripeError,
  stripeCheckoutUserMessage,
  unlockComplimentaryCheckoutPromo,
  type CheckoutUiMode,
} from "@/lib/checkout";
import { posApi } from "@/lib/pos-access";
import {
  companyHasPosAccess,
  posAddonCheckoutParams,
  readPosCompany,
  savePosSubscription,
  unlockPosAddon,
} from "@/lib/pos-billing";
import { parseBillingInterval } from "@/lib/billing-interval";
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
import { asRecord, HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function requestedUiMode(value: unknown, publishableKeyConfigured: boolean): CheckoutUiMode {
  if (value === "hosted") return "hosted";
  if (value === "embedded" && publishableKeyConfigured) return "embedded";
  return publishableKeyConfigured ? "embedded" : "hosted";
}

export async function GET(request: Request) {
  return posApi(async () => {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
    if (!sessionId) throw new HttpError(400, "Checkout session is required.");
    const stripe = stripeClient();
    if (!stripe) throw new HttpError(503, BILLING_UNAVAILABLE_MESSAGE);
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription", "discounts.promotion_code"],
    });
    const sessionCompanyId = Number(session.metadata?.companyId || session.client_reference_id);
    if (sessionCompanyId !== owner.companyId) {
      throw new HttpError(403, "That checkout session does not belong to this company.");
    }
    if (session.metadata?.addon !== "pos") throw new HttpError(400, "That checkout session is not a POS add-on.");
    if (!checkoutSessionPaymentComplete(session)) {
      return viewerJson({ paid: false, status: session.status, paymentStatus: session.payment_status });
    }
    const subscriptionId = stripeId(session.subscription);
    await savePosSubscription({
      companyId: owner.companyId,
      subscriptionId,
      status: "active",
      billingInterval: session.metadata?.pos_interval ?? session.metadata?.interval ?? "month",
    });
    await unlockComplimentaryCheckoutPromo({
      stripe,
      session,
      companyId: owner.companyId,
    });
    if (session.payment_status === "no_payment_required") {
      await unlockPosAddon(owner.companyId, "Complimentary POS access");
    }
    const company = await readPosCompany(owner.companyId);
    return viewerJson({ paid: companyHasPosAccess(company), status: "active" });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    if (!(await rateLimit(accountKey("pos-addon-checkout", owner.email), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many checkout attempts. Try again later.");
    }
    const body = asRecord(await request.json().catch(() => ({})));
    const interval = parseBillingInterval(body.interval);
    const company = await readPosCompany(owner.companyId);
    if (companyHasPosAccess(company) && company.posAddonActive) {
      throw new HttpError(409, "Blossom POS is already active for this company.");
    }

    const promo = body.promoCode ? await lookupPromoCode(body.promoCode) : null;
    if (promo && promoBlockedForInterval(promo, interval)) {
      throw new HttpError(400, FIRST_MONTH_ANNUAL_MESSAGE);
    }
    if (company.billingExempt || (promo && isComplimentaryPromo(promo))) {
      if (promo && isComplimentaryPromo(promo)) {
        const billing = await readCompanyBilling(owner.companyId);
        await complimentaryUnlockFromPromo({
          companyId: owner.companyId,
          planTier: billing.planTier ?? "scale",
          promo,
        });
      } else {
        await unlockPosAddon(owner.companyId, promo?.note || "Complimentary POS access");
      }
      return viewerJson({ unlocked: true, promoCode: promo?.code ?? null, posUnlocked: true });
    }

    if (!stripeCheckoutReady()) {
      throw new HttpError(503, BILLING_UNAVAILABLE_MESSAGE);
    }
    const stripe = stripeClient();
    if (!stripe) throw new HttpError(503, BILLING_UNAVAILABLE_MESSAGE);

    const billing = await readCompanyBilling(owner.companyId);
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
    const coupon = promo
      ? await ensurePromoCoupon(stripe, promo.code, promo.percentOff, promo.duration)
      : null;
    const origin = appOrigin(request);
    const uiMode = requestedUiMode(body.uiMode, stripePublishableKey() !== "");
    try {
      const session = await stripe.checkout.sessions.create(
        posAddonCheckoutParams({
          origin,
          customerId,
          companyId: owner.companyId,
          uiMode,
          coupon,
          interval,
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
      logStripeError("POS add-on checkout failed", error);
      if (isStripeError(error)) {
        return Response.json({ error: stripeCheckoutUserMessage() }, { status: 502 });
      }
      throw error;
    }
  });
}
