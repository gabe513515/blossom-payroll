import { requireCompany, seesTeam, viewerJson } from "@/lib/access";
import { listComplianceAlerts } from "@/lib/alerts";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const employeeId = seesTeam(viewer.role) ? null : viewer.employeeId;
    return viewerJson({ alerts: await listComplianceAlerts(viewer.companyId, employeeId) });
  } catch (error) {
    return jsonError(error);
  }
}
