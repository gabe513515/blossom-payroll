import { requireCompany, requireHiring, seesTeam, viewerJson } from "@/lib/access";
import { onboardingProgressForCompany } from "@/lib/onboarding-progress";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (seesTeam(viewer.role)) {
      const hiring = await requireHiring(request);
      if (hiring instanceof Response) return hiring;
      return viewerJson({ progress: await onboardingProgressForCompany(hiring.companyId) });
    }
    return viewerJson({
      progress: await onboardingProgressForCompany(viewer.companyId, viewer.employeeId),
    });
  } catch (error) {
    return jsonError(error);
  }
}
