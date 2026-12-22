import { requireCompanyAllowUnpaid, viewerJson } from "@/lib/access";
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
    const owner = await requireCompanyAllowUnpaid(request);
    if (owner instanceof Response) return owner;
    const billing = await readCompanyBilling(owner.companyId);
    const ready = stripeCheckoutReady();
    return viewerJson({
      plans: publicPlans(),
      launchOffer: launchOfferActive(),
      stripeConfigured: ready,
      publishableKeyConfigured: Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || process.env.STRIPE_PUBLISHABLE_KEY?.trim()),
      setupNote: ready
        ? null
        : "Billing is not configured. Contact support or add STRIPE_SECRET_KEY before this company can open payroll.",
      employeeCount: await employeeCount(owner.companyId),
      customMonthlyPrice:
        billing.customMonthlyPriceCents == null ? null : Math.round(billing.customMonthlyPriceCents) / 100,
      customPricingNote: billing.customPricingNote,
      subscription: {
        planTier: billing.planTier,
        status: billing.subscriptionStatus,
        currentPeriodEnd: billing.currentPeriodEnd,
        canManage: Boolean(billing.stripeCustomerId),
        paidAccess: billing.billingExempt || billing.subscriptionStatus === "active" || billing.subscriptionStatus === "trialing",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
