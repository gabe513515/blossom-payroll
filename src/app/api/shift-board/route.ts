import { requireApprover, requireCompany, viewerJson } from "@/lib/access";
import {
  decideSwap,
  listShiftBoard,
  pickupDrop,
  requestDrop,
  requestSwap,
  respondToSwap,
  saveShiftSwapSettings,
} from "@/lib/shift-board";
import { listClaimReviews, listOpenShifts } from "@/lib/workforce-schedule";
import { asRecord, HttpError, jsonError, optionalString, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const board = await listShiftBoard(viewer.companyId);
    const [openShifts, reviews] = await Promise.all([
      listOpenShifts(viewer.companyId),
      listClaimReviews(viewer.companyId),
    ]);
    return viewerJson({
      ...board,
      settings: { ...board.settings, enabled: true },
      openShifts: openShifts.filter((row) => row.status === "open" || row.status === "pending_review"),
      reviews: reviews.filter((row) => row.status === "pending"),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const action = typeof body.action === "string" ? body.action : "";
    if (action === "settings") {
      if (viewer.role !== "admin" && viewer.role !== "specialist") {
        throw new HttpError(403, "Company admins and payroll specialists only.");
      }
      return viewerJson({
        settings: await saveShiftSwapSettings(viewer.companyId, {
          enabled: Boolean(body.enabled),
          requiresManager: body.requiresManager !== false,
        }),
      });
    }
    if (viewer.employeeId == null && action !== "decide") {
      throw new HttpError(403, "Link your staff record before using shift swap or drop.");
    }
    if (action === "drop") {
      return viewerJson(await requestDrop(viewer.companyId, viewer.employeeId!, requiredId(body.shiftId, "Shift"), optionalString(body.note, "Note", 300)));
    }
    if (action === "pickup") {
      return viewerJson(await pickupDrop(viewer.companyId, viewer.employeeId!, requiredId(body.requestId, "Request")));
    }
    if (action === "swap") {
      return viewerJson(
        await requestSwap(
          viewer.companyId,
          viewer.employeeId!,
          requiredId(body.shiftId, "Shift"),
          requiredId(body.toEmployeeId, "Teammate"),
          body.targetShiftId == null || body.targetShiftId === "" ? null : requiredId(body.targetShiftId, "Teammate shift"),
          optionalString(body.note, "Note", 300),
        ),
      );
    }
    if (action === "respond") {
      return viewerJson(
        await respondToSwap(viewer.companyId, viewer.employeeId!, requiredId(body.requestId, "Request"), body.accept === true),
      );
    }
    if (action === "decide") {
      const manager = await requireApprover(request);
      if (manager instanceof Response) return manager;
      return viewerJson(await decideSwap(manager.companyId, requiredId(body.requestId, "Request"), body.approve === true));
    }
    throw new HttpError(400, "Unknown shift board action.");
  } catch (error) {
    return jsonError(error);
  }
}
