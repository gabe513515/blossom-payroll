import { requireApprover, requireCompany, viewerJson } from "@/lib/access";
import { businessToday, isIsoDate, startOfWeek } from "@/lib/dates";
import { saveFairSchedulingSettings } from "@/lib/fair-scheduling";
import {
  applyAutoAssign,
  applyRotation,
  claimOpenShift,
  copyPreviousWeek,
  decideClaimReview,
  floatStaff,
  loadWorkforceDesk,
  markUnplannedAbsence,
  postOpenShift,
  previewAutoAssign,
} from "@/lib/workforce-schedule";
import {
  asRecord,
  HttpError,
  jsonError,
  optionalString,
  requiredDate,
  requiredId,
  requiredTime,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const weekParam = url.searchParams.get("week") ?? businessToday();
    if (!isIsoDate(weekParam)) throw new HttpError(400, "Week must be a date.");
    return viewerJson(await loadWorkforceDesk(manager.companyId, startOfWeek(weekParam)));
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

    if (action === "claim") {
      return viewerJson(await claimOpenShift(viewer, requiredId(body.openShiftId, "Open shift")));
    }

    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;

    if (action === "settings") {
      return viewerJson({
        settings: await saveFairSchedulingSettings(manager.companyId, {
          noticeHours: body.noticeHours == null ? undefined : Number(body.noticeHours),
          premiumHours: body.premiumHours == null ? undefined : Number(body.premiumHours),
          maxWeeklyHours: body.maxWeeklyHours == null ? undefined : Number(body.maxWeeklyHours),
          minRestHours: body.minRestHours == null ? undefined : Number(body.minRestHours),
        }),
      });
    }
    if (action === "post") {
      return viewerJson({
        openShifts: await postOpenShift(manager, {
          departmentId: requiredId(body.departmentId, "Department"),
          date: requiredDate(body.date, "Date"),
          startTime: requiredTime(body.startTime, "Start time"),
          endTime: requiredTime(body.endTime, "End time"),
          shiftType: optionalString(body.shiftType, "Shift type", 20),
          notes: optionalString(body.notes, "Notes", 400),
        }),
      });
    }
    if (action === "float") {
      return viewerJson({
        shift: await floatStaff(manager, {
          employeeId: requiredId(body.employeeId, "Employee"),
          targetDepartmentId: requiredId(body.targetDepartmentId, "Team"),
          date: requiredDate(body.date, "Date"),
          startTime: requiredTime(body.startTime, "Start time"),
          endTime: requiredTime(body.endTime, "End time"),
          reason: optionalString(body.reason, "Reason", 80),
        }),
      });
    }
    if (action === "absence") {
      return viewerJson({
        shift: await markUnplannedAbsence(manager, {
          shiftId: requiredId(body.shiftId, "Shift"),
          fill: body.fill === "float" ? "float" : "billboard",
          replacementEmployeeId:
            body.replacementEmployeeId == null || body.replacementEmployeeId === ""
              ? undefined
              : requiredId(body.replacementEmployeeId, "Replacement"),
          reason: optionalString(body.reason, "Reason", 80),
        }),
      });
    }
    if (action === "rotation") {
      const employeeIds = Array.isArray(body.employeeIds)
        ? body.employeeIds.map((value) => requiredId(value, "Employee"))
        : [];
      if (employeeIds.length === 0) throw new HttpError(400, "Choose at least one employee.");
      return viewerJson(
        await applyRotation(manager, {
          templateId: requiredId(body.templateId, "Template"),
          employeeIds,
          weekStart: startOfWeek(requiredDate(body.weekStart, "Week")),
          reason: optionalString(body.reason, "Reason", 80),
        }),
      );
    }
    if (action === "copy-week") {
      return viewerJson(await copyPreviousWeek(manager, startOfWeek(requiredDate(body.weekStart, "Week"))));
    }
    if (action === "auto-preview") {
      return viewerJson(
        await previewAutoAssign({
          companyId: manager.companyId,
          weekStart: startOfWeek(requiredDate(body.weekStart, "Week")),
          allowCrossTeam: body.allowCrossTeam !== false,
        }),
      );
    }
    if (action === "auto-apply") {
      return viewerJson(
        await applyAutoAssign({
          viewer: manager,
          weekStart: startOfWeek(requiredDate(body.weekStart, "Week")),
          allowCrossTeam: body.allowCrossTeam !== false,
          reason: optionalString(body.reason, "Reason", 80),
        }),
      );
    }
    if (action === "decide-claim") {
      return viewerJson(await decideClaimReview(manager, requiredId(body.reviewId, "Review"), body.approve === true));
    }
    throw new HttpError(400, "Unknown workforce scheduling action.");
  } catch (error) {
    return jsonError(error);
  }
}
