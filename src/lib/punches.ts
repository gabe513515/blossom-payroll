import { writeAudit } from "./audit";
import { businessToday, localDateTime, minutesBetween, paidHours } from "./dates";
import { sql } from "./db";
import { evaluateGeofence, type WorksitePoint } from "./geo";
import { getTimekeepingConfig } from "./timekeeping";
import { HttpError } from "./validate";

export type PunchType = "clock_in" | "clock_out" | "meal_start" | "meal_end" | "break_start" | "break_end";

export type PunchInput = {
  companyId: number;
  employeeId: number;
  actorSub: string;
  actorEmail: string;
  punchType: PunchType;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  overrideReason?: string;
  overrideBy?: string;
  /** True for staff PIN punches made at the company register, which is inside the worksite. */
  registerClock?: boolean;
};

async function worksitesForPunch(companyId: number, employeeId: number): Promise<WorksitePoint[]> {
  const assigned = await sql<{ id: number; latitude: number; longitude: number; radius_meters: number }>(
    `select w.id, w.latitude, w.longitude, w.radius_meters
     from company_worksites w
     join employees e on e.company_id = w.company_id
     where w.company_id = $1 and e.id = $2 and (e.worksite_id is null or e.worksite_id = w.id)
     order by case when e.worksite_id = w.id then 0 when w.is_primary then 1 else 2 end, w.id`,
    [companyId, employeeId],
  );
  if (assigned.length > 0) {
    return assigned.map((row) => ({
      id: row.id,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      radiusMeters: Number(row.radius_meters),
    }));
  }
  const all = await sql<{ id: number; latitude: number; longitude: number; radius_meters: number }>(
    "select id, latitude, longitude, radius_meters from company_worksites where company_id = $1",
    [companyId],
  );
  return all.map((row) => ({
    id: row.id,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeters: Number(row.radius_meters),
  }));
}

export async function currentPunchState(companyId: number, employeeId: number) {
  const rows = await sql<{ punch_type: string; punched_at: string; work_date: string }>(
    `select punch_type, punched_at::text as punched_at, work_date::text as work_date
     from time_punches
     where company_id = $1 and employee_id = $2
     order by punched_at desc, id desc
     limit 1`,
    [companyId, employeeId],
  );
  const last = rows[0]?.punch_type ?? null;
  return {
    lastPunch: last,
    lastPunchAt: rows[0]?.punched_at ?? null,
    clockedIn: last === "clock_in" || last === "meal_end" || last === "break_end",
    onMeal: last === "meal_start",
    onBreak: last === "break_start",
    workDate: rows[0]?.work_date?.slice(0, 10) ?? null,
  };
}

export async function recordPunch(input: PunchInput) {
  const empRows = await sql<{ status: string }>(
    "select status from employees where id = $1 and company_id = $2",
    [input.employeeId, input.companyId],
  );
  if (!empRows[0]) throw new HttpError(404, "Employee was not found.");
  if (empRows[0].status === "terminated" || empRows[0].status === "inactive") {
    throw new HttpError(403, "Terminated or inactive employees cannot clock in or record punches.");
  }
  if (empRows[0].status !== "active") {
    throw new HttpError(403, "Only active employees can clock in or record punches.");
  }
  const config = await getTimekeepingConfig(input.companyId);
  const local = localDateTime(config.timezone);
  const state = await currentPunchState(input.companyId, input.employeeId);
  assertPunchSequence(state, input.punchType);

  const needsLocation = input.punchType === "clock_in" || input.punchType === "clock_out";
  let inside: boolean | null = null;
  let worksiteId: number | null = null;
  let lowAccuracy = false;
  if (needsLocation && config.geofenceRequired && !input.registerClock) {
    if (input.latitude == null || input.longitude == null) {
      throw new HttpError(400, "Location is required to clock in or clock out. Pay stubs, the handbook, schedule, and policies stay available if location is denied.");
    }
    const exception = (
      await sql<{ id: number }>(
        "select id from remote_work_exceptions where company_id = $1 and employee_id = $2 and work_date = $3",
        [input.companyId, input.employeeId, local.date],
      )
    )[0];
    const sites = await worksitesForPunch(input.companyId, input.employeeId);
    const result = evaluateGeofence(
      input.latitude,
      input.longitude,
      input.accuracyMeters ?? null,
      sites,
      config.gpsAccuracyThresholdMeters,
    );
    inside = result.inside || Boolean(exception) || Boolean(input.overrideReason);
    worksiteId = result.worksiteId;
    lowAccuracy = result.lowAccuracy;
    if (!inside && !input.overrideReason) {
      throw new HttpError(403, "This punch is outside the worksite perimeter. Ask a manager to approve a remote-work exception or override.");
    }
  }

  const inserted = await sql<{ id: number }>(
    `insert into time_punches
      (company_id, employee_id, punch_type, work_date, latitude, longitude, accuracy_meters, worksite_id, inside_geofence, low_accuracy, override_reason, override_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     returning id`,
    [
      input.companyId,
      input.employeeId,
      input.punchType,
      state.clockedIn && input.punchType !== "clock_in" ? state.workDate ?? local.date : local.date,
      input.latitude ?? null,
      input.longitude ?? null,
      input.accuracyMeters ?? null,
      worksiteId,
      inside,
      lowAccuracy,
      input.overrideReason ?? "",
      input.overrideBy ?? "",
    ],
  );

  if (input.punchType === "clock_out") {
    await closeTimesheetFromPunches(input, config.timezone, local.time, lowAccuracy);
  }

  await writeAudit({
    companyId: input.companyId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    action: input.punchType,
    entityType: "time_punch",
    entityId: inserted[0].id,
    newValues: { punchType: input.punchType, workDate: local.date, lowAccuracy },
  });

  return { punchId: inserted[0].id, state: await currentPunchState(input.companyId, input.employeeId), lowAccuracy };
}

function assertPunchSequence(
  state: { lastPunch: string | null; clockedIn: boolean; onMeal: boolean; onBreak: boolean },
  punchType: PunchType,
) {
  if (punchType === "clock_in") {
    if (state.clockedIn || state.onMeal || state.onBreak) throw new HttpError(409, "You are already clocked in.");
    return;
  }
  if (!state.clockedIn && !state.onMeal && !state.onBreak) {
    throw new HttpError(409, "Clock in before recording another punch.");
  }
  if (punchType === "meal_start" && (state.onMeal || state.onBreak)) throw new HttpError(409, "End the current meal or break first.");
  if (punchType === "break_start" && (state.onMeal || state.onBreak)) throw new HttpError(409, "End the current meal or break first.");
  if (punchType === "meal_end" && !state.onMeal) throw new HttpError(409, "Start a meal before ending it.");
  if (punchType === "break_end" && !state.onBreak) throw new HttpError(409, "Start a break before ending it.");
  if (punchType === "clock_out" && (state.onMeal || state.onBreak)) throw new HttpError(409, "End the meal or break before clocking out.");
}

async function closeTimesheetFromPunches(input: PunchInput, timezone: string, clockOut: string, lowAccuracy: boolean) {
  const config = await getTimekeepingConfig(input.companyId);
  const punches = await sql<{ punch_type: string; punched_at: string; work_date: string }>(
    `select punch_type, punched_at::text as punched_at, work_date::text as work_date
     from time_punches
     where company_id = $1 and employee_id = $2
     order by punched_at desc, id desc
     limit 20`,
    [input.companyId, input.employeeId],
  );
  const clockInPunch = [...punches].reverse().find((row) => row.punch_type === "clock_in");
  if (!clockInPunch) return;
  const workDate = clockInPunch.work_date.slice(0, 10);
  const clockIn = localDateTime(timezone, new Date(clockInPunch.punched_at)).time;
  let breakMinutes = 0;
  let mealStart: Date | null = null;
  let breakStart: Date | null = null;
  for (const punch of [...punches].reverse()) {
    if (punch.punch_type === "meal_start") mealStart = new Date(punch.punched_at);
    if (punch.punch_type === "meal_end" && mealStart) {
      breakMinutes += Math.max(0, Math.round((new Date(punch.punched_at).getTime() - mealStart.getTime()) / 60000));
      mealStart = null;
    }
    if (punch.punch_type === "break_start") breakStart = new Date(punch.punched_at);
    if (punch.punch_type === "break_end" && breakStart) {
      if (!config.restBreakPaid) {
        breakMinutes += Math.max(0, Math.round((new Date(punch.punched_at).getTime() - breakStart.getTime()) / 60000));
      }
      breakStart = null;
    }
  }
  const durationHours = minutesBetween(clockIn, clockOut) / 60;
  if (durationHours >= config.mealRequiredAfterHours && breakMinutes < config.minBreakMinutes) {
    breakMinutes = Math.max(breakMinutes, config.mealPaid ? 0 : config.mealBreakMinutes);
  }
  breakMinutes = Math.min(config.maxBreakMinutes, Math.max(config.minBreakMinutes, breakMinutes));
  const overnight = clockOut < clockIn;
  const status = lowAccuracy ? "flagged" : "pending";
  const inserted = await sql<{ id: number }>(
    `insert into timesheets
      (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, overnight, geofence_flagged, clock_out_lat, clock_out_lng, gps_accuracy_meters)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     returning id`,
    [
      input.employeeId,
      workDate,
      clockIn,
      clockOut,
      breakMinutes,
      status,
      lowAccuracy ? "Low GPS accuracy. Manager review required." : "",
      overnight,
      lowAccuracy,
      input.latitude ?? null,
      input.longitude ?? null,
      input.accuracyMeters ?? null,
    ],
  );
  void paidHours;
  void businessToday;
  await sql("update time_punches set timesheet_id = $1 where company_id = $2 and employee_id = $3 and timesheet_id is null", [
    inserted[0].id,
    input.companyId,
    input.employeeId,
  ]);
}
