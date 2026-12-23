import { viewerJson } from "@/lib/access";
import { stripeCheckoutReady } from "@/lib/billing";
import { posApi, requirePosRegister, canManagePos, viewerIsPosCashier } from "@/lib/pos-access";
import { companyHasPosAccess, readPosCompany, POS_ADDON_NAME, POS_ADDON_PRICE_CENTS } from "@/lib/pos-billing";
import { CONNECT_SETUP_MESSAGE, syncConnectAccount } from "@/lib/pos-connect";
import { readPosHardwareConfig } from "@/lib/pos-terminal";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await syncConnectAccount(viewer.companyId).catch(() => undefined);
    const [company, hardware] = await Promise.all([
      readPosCompany(viewer.companyId),
      readPosHardwareConfig(viewer.companyId),
    ]);
    return viewerJson({
      addonName: POS_ADDON_NAME,
      addonPriceCents: POS_ADDON_PRICE_CENTS,
      posAccess: companyHasPosAccess(company),
      billingExempt: company.billingExempt,
      posAddonActive: company.posAddonActive,
      termsAccepted: Boolean(company.posTermsAcceptedAt),
      taxRateBps: company.posTaxRateBps,
      canManage: canManagePos(viewer.role),
      cashier: await viewerIsPosCashier(viewer),
      stripeConfigured: stripeCheckoutReady(),
      connect: {
        accountId: company.posStripeAccountId,
        chargesEnabled: company.posStripeChargesEnabled,
        payoutsEnabled: company.posStripePayoutsEnabled,
        setupMessage: CONNECT_SETUP_MESSAGE,
      },
      hardware,
    });
  });
}
