import { requireCompany, viewerJson } from "@/lib/access";
import { loadPayBreakdown } from "@/lib/pay-breakdown";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const requested = url.searchParams.get("employeeId");
    const employeeId = requested ? requiredId(requested, "Employee") : viewer.employeeId;
    if (employeeId == null) throw new HttpError(400, "Choose an employee to open the pay breakdown.");
    return viewerJson(await loadPayBreakdown(viewer, employeeId));
  } catch (error) {
    return jsonError(error);
  }
}
