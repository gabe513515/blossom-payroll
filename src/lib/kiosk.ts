import { writeAudit } from "./audit";
import { requireClockInReview } from "./clock-timesheet-review";
import { currentPayPeriod } from "./compliance";
import { sql } from "./db";
import { evaluateGeofence, type GeofenceResult, type WorksitePoint } from "./geo";
import { verifyPassword } from "./password";
import { normalizeClockPin } from "./pos-clock-pin";
import { currentPunchState, recordPunch } from "./punches";
import { HttpError } from "./validate";

export type KioskGeofenceCheck = {
  enforced: boolean;
  hasWorksites: boolean;
  result: GeofenceResult | null;
};

export async function listCompanyWorksites(companyId: number): Promise<WorksitePoint[]> {
  const rows = await sql<{ id: number; latitude: number; longitude: number; radius_meters: number }>(
    `select id, latitude, longitude, radius_meters
     from company_worksites
     where company_id = $1
     order by is_primary desc, id asc`,
    [companyId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    radiusMeters: Number(r.radius_meters),
  }));
}

export function verifyKioskGeofence(input: {
  worksites: WorksitePoint[];
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  requireGeofence?: boolean;
}): KioskGeofenceCheck {
  if (input.worksites.length === 0) {
    return { enforced: false, hasWorksites: false, result: null };
  }
  const hasCoords =
    typeof input.latitude === "number" &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === "number" &&
    Number.isFinite(input.longitude);

  if (!hasCoords) {
    if (input.requireGeofence) {
      throw new HttpError(400, "Enable tablet location services to verify worksite geofence before clocking.");
    }
    return { enforced: false, hasWorksites: true, result: null };
  }

  const result = evaluateGeofence(
    input.latitude!,
    input.longitude!,
    input.accuracyMeters ?? null,
    input.worksites,
    250,
  );
  if (input.requireGeofence && !result.inside) {
    throw new HttpError(
      403,
      `Kiosk is outside the company worksite radius (${result.distanceMeters ?? "?"}m away).`,
    );
  }
  return { enforced: Boolean(input.requireGeofence), hasWorksites: true, result };
}

export async function lookupKioskEmployeeByPin(companyId: number, rawPin: unknown) {
  const pin = normalizeClockPin(rawPin);
  const rows = await sql<{
    id: number;
    first_name: string;
    last_name: string;
    role: string;
    status: string;
    clock_pin_hash: string;
  }>(
    `select id, first_name, last_name, role, status, clock_pin_hash
     from employees
     where company_id = $1 and clock_pin_hash <> ''`,
    [companyId],
  );
  for (const row of rows) {
    if (await verifyPassword(pin, row.clock_pin_hash)) {
      if (row.status === "terminated" || row.status === "inactive") {
        throw new HttpError(403, "This employee is inactive or terminated and cannot use the kiosk.");
      }
      const state = await currentPunchState(companyId, Number(row.id));
      const period = await currentPayPeriod(companyId);
      const recent = await sql<{ work_date: string; punch_type: string; punched_at: string }>(
        `select work_date::text as work_date, punch_type, punched_at::text as punched_at
         from time_punches
         where company_id = $1 and employee_id = $2 and work_date between $3 and $4
         order by punched_at desc, id desc
         limit 6`,
        [companyId, Number(row.id), period.start, period.end],
      );
      return {
        employeeId: Number(row.id),
        name: `${row.first_name} ${row.last_name}`.trim(),
        role: row.role,
        clockedIn: state.clockedIn,
        onMeal: state.onMeal,
        onBreak: state.onBreak,
        payPeriod: period,
        recentPunches: recent,
      };
    }
  }
  throw new HttpError(403, "Clock PIN was not recognized.");
}

export async function submitKioskPunch(input: {
  companyId: number;
  pin: unknown;
  action: "clock_in" | "clock_out";
  timesheetDecision?: unknown;
  denialReason?: unknown;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  requireGeofence?: boolean;
  actorSub: string;
  actorEmail: string;
}) {
  const employee = await lookupKioskEmployeeByPin(input.companyId, input.pin);
  const worksites = await listCompanyWorksites(input.companyId);
  const geofence = verifyKioskGeofence({
    worksites,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    requireGeofence: input.requireGeofence,
  });

  if (input.action === "clock_in") {
    const review = requireClockInReview({
      timesheetDecision: input.timesheetDecision,
      denialReason: input.denialReason,
    });
    const period = await currentPayPeriod(input.companyId);
    await sql(
      `insert into timesheet_clock_reviews (company_id, employee_id, period_start, period_end, status, denial_reason)
       values ($1, $2, $3, $4, $5, $6)`,
      [input.companyId, employee.employeeId, period.start, period.end, review.status, review.denialReason],
    );
    await writeAudit({
      companyId: input.companyId,
      actorSub: input.actorSub,
      actorEmail: input.actorEmail,
      action: review.status === "denied" ? "kiosk.timesheet_denied" : "kiosk.timesheet_approved",
      entityType: "employee",
      entityId: employee.employeeId,
      newValues: {
        status: review.status,
        denialReason: review.denialReason,
        geofenceInside: geofence.result?.inside ?? null,
      },
    });
  } else if (employee.onMeal || employee.onBreak) {
    throw new HttpError(400, "End the meal or break before clocking out.");
  }

  await recordPunch({
    companyId: input.companyId,
    employeeId: employee.employeeId,
    actorSub: input.actorSub,
    actorEmail: input.actorEmail,
    punchType: input.action,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    accuracyMeters: input.accuracyMeters ?? null,
    registerClock: !input.requireGeofence,
  });

  const after = await currentPunchState(input.companyId, employee.employeeId);
  return {
    employeeId: employee.employeeId,
    name: employee.name,
    action: input.action,
    clockedIn: after.clockedIn,
    geofence,
  };
}
