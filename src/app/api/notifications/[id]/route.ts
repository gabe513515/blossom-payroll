import { requireCompany, viewerJson } from "@/lib/access";
import { dismissEmployeeAlert, setEmployeeAlertRead } from "@/lib/employee-alerts";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to update notifications.");
    const id = requiredId((await context.params).id, "Alert");
    const body = asRecord(await request.json());
    const read = body.read !== false && body.read !== "false";
    return viewerJson(await setEmployeeAlertRead(viewer.companyId, viewer.employeeId, id, read));
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to dismiss notifications.");
    const id = requiredId((await context.params).id, "Alert");
    return viewerJson(await dismissEmployeeAlert(viewer.companyId, viewer.employeeId, id));
  } catch (error) {
    return jsonError(error);
  }
}
