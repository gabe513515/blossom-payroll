import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { assertFlsaTimekeeping } from "@/lib/flsa";
import { getTimekeepingConfig, mealCopy } from "@/lib/timekeeping";
import { asRecord, jsonError, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const config = await getTimekeepingConfig(viewer.companyId);
    return viewerJson({ config, mealCopy: mealCopy(config) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const current = await getTimekeepingConfig(manager.companyId);
    const overtimeWeeklyHours = body.overtimeWeeklyHours == null ? current.overtimeWeeklyHours : requiredNumber(body.overtimeWeeklyHours, "Weekly overtime");
    const overtimeMultiplier = body.overtimeMultiplier == null ? current.overtimeMultiplier : requiredNumber(body.overtimeMultiplier, "Overtime multiplier");
    const roundingMode = typeof body.roundingMode === "string" ? body.roundingMode : current.roundingMode;
    assertFlsaTimekeeping({ overtimeWeeklyHours, overtimeMultiplier, roundingMode });
    await sql(
      `update company_timekeeping
       set meal_break_minutes = $1, min_break_minutes = $2, max_break_minutes = $3, meal_required_after_hours = $4,
           meal_paid = $5, rest_break_paid = $6, overtime_weekly_hours = $7, overtime_daily_hours = $8,
           overtime_multiplier = $9, rounding_minutes = $10, rounding_mode = $11, geofence_required = $12,
           gps_accuracy_threshold_meters = $13, holiday_multiplier = $14, updated_at = now()
       where company_id = $15`,
      [
        body.mealBreakMinutes == null ? current.mealBreakMinutes : requiredNumber(body.mealBreakMinutes, "Meal break"),
        body.minBreakMinutes == null ? current.minBreakMinutes : requiredNumber(body.minBreakMinutes, "Minimum break"),
        body.maxBreakMinutes == null ? current.maxBreakMinutes : requiredNumber(body.maxBreakMinutes, "Maximum break"),
        body.mealRequiredAfterHours == null ? current.mealRequiredAfterHours : requiredNumber(body.mealRequiredAfterHours, "Meal threshold"),
        body.mealPaid == null ? current.mealPaid : Boolean(body.mealPaid),
        body.restBreakPaid == null ? current.restBreakPaid : Boolean(body.restBreakPaid),
        overtimeWeeklyHours,
        body.overtimeDailyHours === "" || body.overtimeDailyHours == null ? current.overtimeDailyHours : requiredNumber(body.overtimeDailyHours, "Daily overtime"),
        overtimeMultiplier,
        body.roundingMinutes == null ? current.roundingMinutes : requiredNumber(body.roundingMinutes, "Rounding"),
        roundingMode,
        body.geofenceRequired == null ? current.geofenceRequired : Boolean(body.geofenceRequired),
        body.gpsAccuracyThresholdMeters == null ? current.gpsAccuracyThresholdMeters : requiredNumber(body.gpsAccuracyThresholdMeters, "GPS accuracy"),
        body.holidayMultiplier == null ? current.holidayMultiplier : requiredNumber(body.holidayMultiplier, "Holiday multiplier"),
        manager.companyId,
      ],
    );
    if (typeof body.timezone === "string" && body.timezone.trim()) {
      await sql("update companies set timezone = $1 where id = $2", [body.timezone.trim(), manager.companyId]);
    }
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: "timekeeping",
      entityId: manager.companyId,
      oldValues: current,
      newValues: body,
    });
    const config = await getTimekeepingConfig(manager.companyId);
    return viewerJson({ config, mealCopy: mealCopy(config) });
  } catch (error) {
    return jsonError(error);
  }
}
