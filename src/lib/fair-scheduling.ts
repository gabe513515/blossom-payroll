import { sql } from "./db";
import { HttpError } from "./validate";

export const CHANGE_REASONS = [
  "Unplanned Absence",
  "Demand Spike",
  "Employee Requested",
  "Operational Need",
] as const;

export type ChangeReason = (typeof CHANGE_REASONS)[number];

export type FairSchedulingSettings = {
  noticeHours: number;
  premiumHours: number;
  maxWeeklyHours: number;
  minRestHours: number;
};

export type FairSchedulingIncident = {
  id: number;
  employeeId: number;
  employeeName: string;
  shiftId: number | null;
  changeType: string;
  reason: string;
  employeeInitiated: boolean;
  noticeHours: number;
  notifiedAt: string;
  premiumOwed: boolean;
  premiumHours: number;
  actorName: string;
  createdAt: string;
};

function asBool(value: boolean | number | null | undefined) {
  return value === true || value === 1;
}

export function normalizeChangeReason(value: unknown, fallback: ChangeReason = "Operational Need"): ChangeReason {
  const text = typeof value === "string" ? value.trim() : "";
  return (CHANGE_REASONS as readonly string[]).includes(text) ? (text as ChangeReason) : fallback;
}

export function hoursUntilShift(date: string, startTime: string, now = new Date()): number {
  const start = new Date(`${date}T${startTime}:00`);
  return Math.round(((start.getTime() - now.getTime()) / 36e5) * 100) / 100;
}

export async function getFairSchedulingSettings(companyId: number): Promise<FairSchedulingSettings> {
  const rows = await sql<{
    notice_hours: number;
    premium_hours: string | number;
    max_weekly_hours: string | number;
    min_rest_hours: string | number;
  }>(
    `select notice_hours, premium_hours, max_weekly_hours, min_rest_hours
     from fair_scheduling_settings where company_id = $1`,
    [companyId],
  );
  if (!rows[0]) {
    await sql(
      `insert into fair_scheduling_settings (company_id, notice_hours, premium_hours, max_weekly_hours, min_rest_hours)
       values ($1, 336, 1, 40, 10)`,
      [companyId],
    );
    return { noticeHours: 336, premiumHours: 1, maxWeeklyHours: 40, minRestHours: 10 };
  }
  return {
    noticeHours: Number(rows[0].notice_hours),
    premiumHours: Number(rows[0].premium_hours),
    maxWeeklyHours: Number(rows[0].max_weekly_hours),
    minRestHours: Number(rows[0].min_rest_hours),
  };
}

export async function saveFairSchedulingSettings(
  companyId: number,
  input: Partial<FairSchedulingSettings>,
): Promise<FairSchedulingSettings> {
  const current = await getFairSchedulingSettings(companyId);
  const next = {
    noticeHours: input.noticeHours ?? current.noticeHours,
    premiumHours: input.premiumHours ?? current.premiumHours,
    maxWeeklyHours: input.maxWeeklyHours ?? current.maxWeeklyHours,
    minRestHours: input.minRestHours ?? current.minRestHours,
  };
  if (next.noticeHours !== 72 && next.noticeHours !== 336 && (next.noticeHours < 1 || next.noticeHours > 720)) {
    throw new HttpError(400, "Notice threshold must be between 1 and 720 hours.");
  }
  await sql(
    `update fair_scheduling_settings
     set notice_hours = $1, premium_hours = $2, max_weekly_hours = $3, min_rest_hours = $4
     where company_id = $5`,
    [next.noticeHours, next.premiumHours, next.maxWeeklyHours, next.minRestHours, companyId],
  );
  return getFairSchedulingSettings(companyId);
}

export async function recordFairSchedulingIncident(input: {
  companyId: number;
  employeeId: number;
  shiftId?: number | null;
  changeType: "added" | "modified" | "cancelled";
  reason: string;
  employeeInitiated: boolean;
  date: string;
  startTime: string;
  notifiedAt: string;
  actorName: string;
}): Promise<FairSchedulingIncident | null> {
  const settings = await getFairSchedulingSettings(input.companyId);
  const noticeHours = hoursUntilShift(input.date, input.startTime);
  if (noticeHours >= settings.noticeHours) return null;
  const employeeInitiated = input.employeeInitiated || input.reason === "Employee Requested";
  const premiumOwed = !employeeInitiated;
  const premiumHours = premiumOwed ? settings.premiumHours : 0;
  const inserted = await sql<{ id: number }>(
    `insert into fair_scheduling_incidents (
       company_id, employee_id, shift_id, change_type, reason, employee_initiated,
       notice_hours, notified_at, premium_owed, premium_hours, actor_name
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      input.companyId,
      input.employeeId,
      input.shiftId ?? null,
      input.changeType,
      input.reason,
      employeeInitiated,
      noticeHours,
      input.notifiedAt,
      premiumOwed,
      premiumHours,
      input.actorName,
    ],
  );
  const listed = await listFairSchedulingIncidents(input.companyId, 1, inserted[0]?.id);
  return listed[0] ?? null;
}

export async function listFairSchedulingIncidents(
  companyId: number,
  limit = 40,
  id?: number,
): Promise<FairSchedulingIncident[]> {
  const rows = await sql<{
    id: number;
    employee_id: number;
    employee_name: string;
    shift_id: number | null;
    change_type: string;
    reason: string;
    employee_initiated: boolean | number;
    notice_hours: string | number;
    notified_at: string;
    premium_owed: boolean | number;
    premium_hours: string | number;
    actor_name: string;
    created_at: string;
  }>(
    `select i.id, i.employee_id, e.first_name || ' ' || e.last_name as employee_name, i.shift_id,
            i.change_type, i.reason, i.employee_initiated, i.notice_hours, i.notified_at::text as notified_at,
            i.premium_owed, i.premium_hours, i.actor_name, i.created_at::text as created_at
     from fair_scheduling_incidents i
     join employees e on e.id = i.employee_id
     where i.company_id = $1 ${id ? "and i.id = $3" : ""}
     order by i.id desc
     limit $2`,
    id ? [companyId, limit, id] : [companyId, limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    employeeName: row.employee_name,
    shiftId: row.shift_id == null ? null : Number(row.shift_id),
    changeType: row.change_type,
    reason: row.reason,
    employeeInitiated: asBool(row.employee_initiated),
    noticeHours: Number(row.notice_hours),
    notifiedAt: String(row.notified_at),
    premiumOwed: asBool(row.premium_owed),
    premiumHours: Number(row.premium_hours),
    actorName: row.actor_name,
    createdAt: String(row.created_at),
  }));
}
