import type { CompanyViewer } from "./access";
import { writeAudit } from "./audit";
import { currentPayPeriod } from "./compliance";
import { sql } from "./db";
import { listTimesheets } from "./queries";
import { HttpError, optionalString } from "./validate";

export type ClockReviewStatus = "approved" | "denied";

export async function loadClockTimesheetReview(viewer: CompanyViewer) {
  if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
  const period = await currentPayPeriod(viewer.companyId);
  const [timesheets, punches] = await Promise.all([
    listTimesheets(viewer.companyId, period.start, period.end),
    sql<{ work_date: string; punch_type: string; punched_at: string }>(
      `select work_date::text as work_date, punch_type, punched_at::text as punched_at
       from time_punches
       where company_id = $1 and employee_id = $2 and work_date between $3 and $4
       order by punched_at desc, id desc
       limit 12`,
      [viewer.companyId, viewer.employeeId, period.start, period.end],
    ),
  ]);
  const own = timesheets.filter((row) => row.employeeId === viewer.employeeId);
  const hours = Math.round(own.reduce((sum, row) => sum + row.paidHours, 0) * 100) / 100;
  return {
    payPeriod: period,
    hours,
    timesheets: own.map((row) => ({
      id: row.id,
      workDate: row.workDate,
      clockIn: row.clockIn,
      clockOut: row.clockOut,
      breakMinutes: row.breakMinutes,
      paidHours: row.paidHours,
    })),
    punches: punches.map((row) => ({
      date: String(row.work_date).slice(0, 10),
      type: row.punch_type,
      at: row.punched_at,
    })),
  };
}

export function requireClockInReview(body: Record<string, unknown>): {
  status: ClockReviewStatus;
  denialReason: string;
} {
  const status = body.timesheetDecision;
  if (status !== "approved" && status !== "denied") {
    throw new HttpError(400, "Review and approve or deny your timesheet before clocking in.");
  }
  const denialReason = optionalString(body.denialReason, "Reason for Denial", 500);
  if (status === "denied" && !denialReason) {
    throw new HttpError(400, "Enter a Reason for Denial before submitting.");
  }
  return { status, denialReason: status === "denied" ? denialReason : "" };
}

export async function recordClockTimesheetReview(input: {
  viewer: CompanyViewer;
  status: ClockReviewStatus;
  denialReason: string;
}) {
  if (input.viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
  const period = await currentPayPeriod(input.viewer.companyId);
  const inserted = await sql<{ id: number; responded_at: string }>(
    `insert into timesheet_clock_reviews (company_id, employee_id, period_start, period_end, status, denial_reason)
     values ($1, $2, $3, $4, $5, $6)
     returning id, responded_at::text as responded_at`,
    [input.viewer.companyId, input.viewer.employeeId, period.start, period.end, input.status, input.denialReason],
  );
  await writeAudit({
    companyId: input.viewer.companyId,
    actorSub: input.viewer.sub,
    actorEmail: input.viewer.email,
    action: input.status === "denied" ? "timesheet_clock_denied" : "timesheet_clock_approved",
    entityType: "employee",
    entityId: input.viewer.employeeId,
    newValues: {
      status: input.status,
      denialReason: input.denialReason,
      employeeId: input.viewer.employeeId,
      payPeriod: period,
      respondedAt: inserted[0]?.responded_at ?? "",
    },
  });
  return {
    id: Number(inserted[0]?.id),
    status: input.status,
    denialReason: input.denialReason,
    employeeId: input.viewer.employeeId,
    payPeriod: period,
    respondedAt: inserted[0]?.responded_at ?? "",
  };
}

export async function latestClockDenials(companyId: number, start: string, end: string) {
  const rows = await sql<{
    employee_id: number;
    denial_reason: string;
    responded_at: string;
  }>(
    `select employee_id, denial_reason, responded_at::text as responded_at
     from timesheet_clock_reviews
     where company_id = $1 and status = 'denied' and period_start = $2 and period_end = $3
     order by id desc`,
    [companyId, start, end],
  );
  const latest = new Map<number, { reason: string; respondedAt: string }>();
  for (const row of rows) {
    const employeeId = Number(row.employee_id);
    if (!latest.has(employeeId)) {
      latest.set(employeeId, { reason: row.denial_reason, respondedAt: row.responded_at });
    }
  }
  return latest;
}
