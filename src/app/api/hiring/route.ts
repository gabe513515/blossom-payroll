import { requireHiring, viewerJson } from "@/lib/access";
import { listCandidates, listOnboarding, listOpenings } from "@/lib/people";
import { listDepartments } from "@/lib/queries";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const [openings, candidates, onboarding, departments] = await Promise.all([
      listOpenings(manager.companyId),
      listCandidates(manager.companyId),
      listOnboarding(manager.companyId),
      listDepartments(manager.companyId),
    ]);
    return viewerJson({ openings, candidates, onboarding, departments });
  } catch (error) {
    return jsonError(error);
  }
}
