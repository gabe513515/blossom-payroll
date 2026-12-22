import { publicViewer, requireViewer, viewerJson } from "@/lib/access";
import { billingRequiredMessage, companyHasPaidAccess, stripeCheckoutReady } from "@/lib/billing";
import { isSuperAdminViewer } from "@/lib/super-admin";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) {
      if (viewer.status === 401) return viewerJson({ signedOut: true });
      return viewer;
    }
    const billingActive = viewer.companyId == null ? false : await companyHasPaidAccess(viewer.companyId);
    return viewerJson({
      ...publicViewer(viewer),
      superAdmin: isSuperAdminViewer(viewer),
      billingActive,
      billingConfigured: stripeCheckoutReady(),
      billingMessage: viewer.companyId != null && !billingActive ? billingRequiredMessage() : null,
    });
  } catch (error) {
    return jsonError(error);
  }
}
