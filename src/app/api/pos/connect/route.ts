import { NextResponse } from "next/server";
import { viewerJson } from "@/lib/access";
import { posApi, requirePosManager } from "@/lib/pos-access";
import { companyHasPosAccess, readPosCompany } from "@/lib/pos-billing";
import {
  CONNECT_SETUP_MESSAGE,
  createConnectDashboardLink,
  createConnectOnboardingLink,
  isConnectNotEnabledError,
  syncConnectAccount,
} from "@/lib/pos-connect";
import { appOrigin } from "@/lib/session";
import { HttpError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    const url = new URL(request.url);
    const origin = appOrigin(request);
    if (url.searchParams.get("refresh") === "1") {
      const link = await createConnectOnboardingLink({
        companyId: viewer.companyId,
        companyName: viewer.companyName,
        email: viewer.email,
        origin,
      });
      return NextResponse.redirect(link.url);
    }
    if (url.searchParams.get("dashboard") === "1") {
      const link = await createConnectDashboardLink({ companyId: viewer.companyId, origin });
      return NextResponse.redirect(link.url);
    }
    await syncConnectAccount(viewer.companyId);
    const company = await readPosCompany(viewer.companyId);
    return viewerJson({
      accountId: company.posStripeAccountId,
      chargesEnabled: company.posStripeChargesEnabled,
      payoutsEnabled: company.posStripePayoutsEnabled,
      setupMessage: CONNECT_SETUP_MESSAGE,
    });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    const company = await readPosCompany(viewer.companyId);
    if (!companyHasPosAccess(company)) {
      throw new HttpError(402, "Activate the $100/mo Blossom POS add-on first.", "pos_addon_required");
    }
    try {
      const body = (await request.json().catch(() => ({}))) as { dashboard?: boolean };
      const origin = appOrigin(request);
      if (body.dashboard) {
        return viewerJson(await createConnectDashboardLink({ companyId: viewer.companyId, origin }));
      }
      const link = await createConnectOnboardingLink({
        companyId: viewer.companyId,
        companyName: viewer.companyName,
        email: viewer.email,
        origin,
      });
      return viewerJson(link);
    } catch (error) {
      if (isConnectNotEnabledError(error) || (error instanceof HttpError && error.code === "connect_not_enabled")) {
        throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
      }
      throw error;
    }
  });
}
