import { requireViewer, viewerJson } from "@/lib/access";
import { isSuperAdminViewer } from "@/lib/super-admin";
import { getReferralSummary } from "@/lib/referrals";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const isPartner = Boolean(viewer.firm);
    const isEmployer = viewer.companyId != null && (viewer.role === "admin" || viewer.role === "manager");
    if (!isPartner && !isEmployer && !isSuperAdminViewer(viewer)) {
      throw new HttpError(403, "Referral links are available to company admins and CPA/bookkeeper partners.");
    }
    const summary = await getReferralSummary({
      ownerType: isPartner ? "partner" : "employer",
      companyId: isPartner ? null : viewer.companyId,
      ownerSub: viewer.sub,
      ownerEmail: viewer.email,
      label: isPartner ? viewer.name || viewer.email : viewer.companyName ?? viewer.email,
    });
    return viewerJson(summary);
  } catch (error) {
    return jsonError(error);
  }
}
