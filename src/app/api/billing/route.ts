import { requireOwner, viewerJson } from "@/lib/access";
import {
  employeeCount,
  publicPlans,
  readCompanyBilling,
  stripeCheckoutReady,
} from "@/lib/billing";
import { launchOfferActive } from "@/lib/plans";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    const billing = await readCompanyBilling(owner.companyId);
    const ready = stripeCheckoutReady();
    return viewerJson({
      plans: publicPlans(),
      launchOffer: launchOfferActive(),
      stripeConfigured: ready,
      setupNote: ready
        ? null
        : "Live checkout activates as soon as STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are added in App Secrets.",
      employeeCount: await employeeCount(owner.companyId),
      customMonthlyPrice:
        billing.customMonthlyPriceCents == null ? null : Math.round(billing.customMonthlyPriceCents) / 100,
      customPricingNote: billing.customPricingNote,
      subscription: {
        planTier: billing.planTier,
        status: billing.subscriptionStatus,
        currentPeriodEnd: billing.currentPeriodEnd,
        canManage: Boolean(billing.stripeCustomerId),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
