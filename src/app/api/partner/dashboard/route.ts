import { accessDenied, requireViewer, viewerJson } from "@/lib/access";
import {
  createPartnerReferral,
  loadPartnerPortalDashboard,
  updatePartnerReferralStage,
} from "@/lib/partner-portal";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ALLOWED_STAGES = new Set(["invited", "onboarding", "parallel_run", "live"] as const);

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before opening the Partner Portal.");
    if (!viewer.firm) return accessDenied("Accounting & bookkeeping partner firms only.");
    const dashboard = await loadPartnerPortalDashboard(viewer.sub, viewer.email);
    return viewerJson(dashboard);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before adding referrals.");
    if (!viewer.firm) return accessDenied("Accounting & bookkeeping partner firms only.");
    const body = asRecord(await request.json());
    const id = await createPartnerReferral(viewer.sub, viewer.email, body);
    const dashboard = await loadPartnerPortalDashboard(viewer.sub, viewer.email);
    return viewerJson({ id, ...dashboard }, 201);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before updating referrals.");
    if (!viewer.firm) return accessDenied("Accounting & bookkeeping partner firms only.");
    const body = asRecord(await request.json());
    const referralId = requiredId(body.referralId, "Referral");
    const stage = String(body.stage ?? "");
    if (!ALLOWED_STAGES.has(stage as "invited" | "onboarding" | "parallel_run" | "live")) {
      throw new HttpError(400, "Stage must be invited, onboarding, parallel_run, or live.");
    }
    await updatePartnerReferralStage(
      viewer.sub,
      viewer.email,
      referralId,
      stage as "invited" | "onboarding" | "parallel_run" | "live",
    );
    const dashboard = await loadPartnerPortalDashboard(viewer.sub, viewer.email);
    return viewerJson(dashboard);
  } catch (error) {
    return jsonError(error);
  }
}
