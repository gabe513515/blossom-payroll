import { passwordAccountForSub } from "@/lib/accounts";
import { publicViewer, requireViewer, viewerJson } from "@/lib/access";
import { readAdminViewCookie, type AdminViewMode } from "@/lib/admin-view";
import { billingRequiredMessage, companyHasPaidAccess, stripeCheckoutReady } from "@/lib/billing";
import { readSession, resealSessionCookie } from "@/lib/session";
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
    const superAdmin = isSuperAdminViewer(viewer);
    const viewCookie = superAdmin ? readAdminViewCookie(request) : null;
    const adminViewMode: AdminViewMode | undefined = superAdmin
      ? viewCookie && viewCookie.sub === viewer.sub
        ? viewCookie.mode
        : "admin"
      : undefined;
    const billingActive = viewer.companyId == null ? false : await companyHasPaidAccess(viewer.companyId);
    const response = viewerJson({
      ...publicViewer(viewer),
      superAdmin,
      ...(adminViewMode ? { adminViewMode } : {}),
      billingActive,
      billingConfigured: stripeCheckoutReady(),
      billingMessage: viewer.companyId != null && !billingActive ? billingRequiredMessage() : null,
    });
    const session = await readSession(request);
    if (session?.sub.startsWith("password:")) {
      const account = await passwordAccountForSub(session.sub);
      const liveVerified = Boolean(account && (account.emailVerified || account.companyConfirmed));
      if (account && session.emailVerified !== liveVerified) {
        response.headers.append(
          "set-cookie",
          await resealSessionCookie(request, session, { emailVerified: liveVerified, name: account.name, email: account.email }),
        );
      }
    }
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
