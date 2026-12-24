import { requireOwner, viewerJson } from "@/lib/access";
import {
  BILLING_UNAVAILABLE_MESSAGE,
  employeeCount,
  publicPlans,
  readCompanyBilling,
  stripeCheckoutReady,
} from "@/lib/billing";
import {
  companyHasPosAccess,
  POS_ADDON_ANNUAL_PRICE_CENTS,
  POS_ADDON_NAME,
  POS_ADDON_PRICE_CENTS,
  readPosCompany,
} from "@/lib/pos-billing";
import { sql } from "@/lib/db";
import { getCompanyProfile } from "@/lib/queries";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    const billing = await readCompanyBilling(owner.companyId);
    const pos = await readPosCompany(owner.companyId);
    const company = await getCompanyProfile(owner.companyId);
    const ready = stripeCheckoutReady();
    const paidAccess =
      billing.billingExempt || billing.subscriptionStatus === "active" || billing.subscriptionStatus === "trialing";
    return viewerJson({
      plans: publicPlans(),
      launchOffer: false,
      stripeConfigured: ready,
      publishableKeyConfigured: Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || process.env.STRIPE_PUBLISHABLE_KEY?.trim()),
      setupNote: ready || paidAccess
        ? null
        : BILLING_UNAVAILABLE_MESSAGE,
      companyIndustry: company.industry ?? "",
      employeeCount: await employeeCount(owner.companyId),
      finalizedPayRunsCount: Number(
        (
          await sql<{ count: number | string }>(
            "select count(*) as count from pay_runs where company_id = $1 and status in ('processed', 'paid')",
            [owner.companyId],
          )
        )[0]?.count ?? 0,
      ),
      customMonthlyPrice:
        billing.customMonthlyPriceCents == null ? null : Math.round(billing.customMonthlyPriceCents) / 100,
      customPricingNote: billing.customPricingNote,
      subscription: {
        planTier: billing.planTier,
        status: billing.subscriptionStatus,
        currentPeriodEnd: billing.currentPeriodEnd,
        canManage: Boolean(billing.stripeCustomerId),
        paidAccess,
        billingInterval: billing.billingInterval,
      },
      posAddon: {
        name: POS_ADDON_NAME,
        monthlyPrice: POS_ADDON_PRICE_CENTS / 100,
        annualPrice: POS_ADDON_ANNUAL_PRICE_CENTS / 100,
        active: companyHasPosAccess(pos),
        billingExempt: pos.billingExempt,
        subscriptionId: pos.posStripeSubscriptionId,
        billingInterval: pos.posBillingInterval,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
