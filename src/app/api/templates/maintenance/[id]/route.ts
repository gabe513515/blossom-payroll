import { requireOpsTemplates, viewerJson } from "@/lib/access";
import { businessToday, isIsoDate } from "@/lib/dates";
import {
  deleteMaintenanceAsset,
  markMaintenanceServiced,
  parseMaintenanceInput,
  updateMaintenanceAsset,
} from "@/lib/ops-maintenance-store";
import { asRecord, HttpError, jsonError, optionalString, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireOpsTemplates(request);
    if (viewer instanceof Response) return viewer;
    const { id } = await context.params;
    const assetId = requiredId(id, "Maintenance item");
    const body = asRecord(await request.json());
    if (body.markServiced === true) {
      const servicedOn =
        typeof body.lastServiced === "string" && body.lastServiced
          ? body.lastServiced.slice(0, 10)
          : businessToday();
      if (!isIsoDate(servicedOn)) throw new HttpError(400, "Last serviced must be a date.");
      const asset = await markMaintenanceServiced(
        viewer.companyId,
        assetId,
        servicedOn,
        optionalString(body.technicianNotes, "Technician/Notes", 500),
      );
      return viewerJson({ asset });
    }
    const asset = await updateMaintenanceAsset(viewer.companyId, assetId, parseMaintenanceInput(body));
    return viewerJson({ asset });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireOpsTemplates(request);
    if (viewer instanceof Response) return viewer;
    const { id } = await context.params;
    await deleteMaintenanceAsset(viewer.companyId, requiredId(id, "Maintenance item"));
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
