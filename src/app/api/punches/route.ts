import { requireCompany, viewerJson } from "@/lib/access";
import { extractIdempotencyKey, withIdempotency } from "@/lib/idempotency";
import { recordClockTimesheetReview, requireClockInReview } from "@/lib/clock-timesheet-review";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { currentPunchState, recordPunch, type PunchType } from "@/lib/punches";
import { getTimekeepingConfig, mealCopy } from "@/lib/timekeeping";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const TYPES = new Set(["clock_in", "clock_out", "meal_start", "meal_end", "break_start", "break_end"]);

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    const [state, config] = await Promise.all([
      currentPunchState(viewer.companyId, viewer.employeeId),
      getTimekeepingConfig(viewer.companyId),
    ]);
    const today = businessToday(config.timezone);
    const punches = await sql<{ punch_type: string; punched_at: string }>(
      `select punch_type, punched_at::text as punched_at
       from time_punches
       where company_id = $1 and employee_id = $2 and work_date = $3
       order by punched_at, id`,
      [viewer.companyId, viewer.employeeId, today],
    );
    const notice = (
      await sql<{ gps_notice_acknowledged_at: string | null }>(
        "select gps_notice_acknowledged_at::text as gps_notice_acknowledged_at from employees where id = $1 and company_id = $2",
        [viewer.employeeId, viewer.companyId],
      )
    )[0];
    return viewerJson({
      state,
      config,
      mealCopy: mealCopy(config),
      today,
      punches: punches.map((row) => ({ type: row.punch_type, at: row.punched_at })),
      lastPunchAt: state.lastPunchAt,
      gpsNoticeAcknowledged: Boolean(notice?.gps_notice_acknowledged_at),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    const body = asRecord(await request.json());
    const punchType = typeof body.punchType === "string" ? body.punchType : "";
    if (!TYPES.has(punchType)) throw new HttpError(400, "Punch type is invalid.");
    const employee = (
      await sql<{ status: string }>("select status from employees where id = $1 and company_id = $2", [
        viewer.employeeId,
        viewer.companyId,
      ])
    )[0];
    const review =
      punchType === "clock_in" && employee?.status !== "terminated" && employee?.status !== "inactive"
        ? requireClockInReview(body)
        : null;
    const explicitKey = extractIdempotencyKey(request);
    const executePunch = async () => {
      const result = await recordPunch({
        companyId: viewer.companyId,
        employeeId: viewer.employeeId!,
        actorSub: viewer.sub,
        actorEmail: viewer.email,
        punchType: punchType as PunchType,
        latitude: body.latitude == null || body.latitude === "" ? null : Number(body.latitude),
        longitude: body.longitude == null || body.longitude === "" ? null : Number(body.longitude),
        accuracyMeters: body.accuracyMeters == null || body.accuracyMeters === "" ? null : Number(body.accuracyMeters),
      });
      const timesheetReview = review
        ? await recordClockTimesheetReview({
            viewer,
            status: review.status,
            denialReason: review.denialReason,
          })
        : null;
      return { status: 201, body: { ...result, timesheetReview } };
    };
    const execution = explicitKey
      ? await withIdempotency({
          scope: `punch:${viewer.companyId}:${viewer.employeeId}`,
          key: explicitKey,
          ttlMs: 30_000,
          run: executePunch,
        })
      : await withIdempotency({
          scope: `punch:${viewer.companyId}:${viewer.employeeId}`,
          key: `${punchType}:${Math.floor(Date.now() / 3000)}`,
          ttlMs: 3_000,
          run: executePunch,
        });
    return viewerJson(execution.body, execution.status);
  } catch (error) {
    return jsonError(error);
  }
}
