import { requireCompany, viewerJson } from "@/lib/access";
import { listEmployeeAlerts } from "@/lib/employee-alerts";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to open notifications.");
    return viewerJson(await listEmployeeAlerts(viewer.companyId, viewer.employeeId));
  } catch (error) {
    return jsonError(error);
  }
}
