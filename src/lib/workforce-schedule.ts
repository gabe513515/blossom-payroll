import type { CompanyViewer } from "./access";
import { addDays, hoursBetween } from "./dates";
import { sql } from "./db";
import { createScheduleChangeAlert, scheduleChangeDetail } from "./employee-alerts";
import { getFairSchedulingSettings, listFairSchedulingIncidents, normalizeChangeReason, recordFairSchedulingIncident } from "./fair-scheduling";
import { coverageRulesFor, roundHours } from "./labor";
import { activeShifts, buildLaborForecast } from "./labor-forecast";
import { getCompanyProfile, getEmployee, getShift, listDepartments, listEmployees, listShifts } from "./queries";
import { applyAutoAssign, previewAutoAssign } from "./schedule-auto-assign";
import { listScheduleAudit, writeScheduleAudit } from "./schedule-audit";
import { checkScheduleCompliance } from "./schedule-compliance";
import { HttpError } from "./validate";

export type OpenShift = {
  id: number;
  departmentId: number;
  departmentName: string;
  date: string;
  startTime: string;
  endTime: string;
  shiftType: string;
  notes: string;
  status: string;
  postedByName: string;
  claimedByEmployeeId: number | null;
};

export type ClaimReview = {
  id: number;
  openShiftId: number | null;
  requestId: number | null;
  employeeId: number;
  employeeName: string;
  kind: string;
  status: string;
  violations: string[];
  createdAt: string;
};

function clock(value: string) {
  return String(value).slice(0, 5);
}

export async function listOpenShifts(companyId: number, start?: string, end?: string): Promise<OpenShift[]> {
  const rows = await sql<{
    id: number;
    department_id: number;
    department_name: string;
    shift_date: string;
    start_time: string;
    end_time: string;
    shift_type: string;
    notes: string;
    status: string;
    posted_by_name: string;
    claimed_by_employee_id: number | null;
  }>(
    `select o.id, o.department_id, d.name as department_name, o.shift_date::text as shift_date,
            o.start_time::text as start_time, o.end_time::text as end_time, o.shift_type, o.notes, o.status,
            o.posted_by_name, o.claimed_by_employee_id
     from open_shifts o
     join departments d on d.id = o.department_id
     where o.company_id = $1
       ${start && end ? "and o.shift_date between $2 and $3" : ""}
     order by o.shift_date, o.start_time, o.id`,
    start && end ? [companyId, start, end] : [companyId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    departmentId: Number(row.department_id),
    departmentName: row.department_name,
    date: String(row.shift_date).slice(0, 10),
    startTime: clock(row.start_time),
    endTime: clock(row.end_time),
    shiftType: row.shift_type,
    notes: row.notes,
    status: row.status,
    postedByName: row.posted_by_name,
    claimedByEmployeeId: row.claimed_by_employee_id == null ? null : Number(row.claimed_by_employee_id),
  }));
}

export async function listClaimReviews(companyId: number): Promise<ClaimReview[]> {
  const rows = await sql<{
    id: number;
    open_shift_id: number | null;
    request_id: number | null;
    employee_id: number;
    employee_name: string;
    kind: string;
    status: string;
    violations: string;
    created_at: string;
  }>(
    `select r.id, r.open_shift_id, r.request_id, r.employee_id,
            e.first_name || ' ' || e.last_name as employee_name,
            r.kind, r.status, r.violations, r.created_at::text as created_at
     from shift_claim_reviews r
     join employees e on e.id = r.employee_id
     where r.company_id = $1
     order by r.id desc`,
    [companyId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    openShiftId: row.open_shift_id == null ? null : Number(row.open_shift_id),
    requestId: row.request_id == null ? null : Number(row.request_id),
    employeeId: Number(row.employee_id),
    employeeName: row.employee_name,
    kind: row.kind,
    status: row.status,
    violations: parseViolations(row.violations),
    createdAt: String(row.created_at),
  }));
}

function parseViolations(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function loadWorkforceDesk(companyId: number, weekStart: string) {
  const weekEnd = addDays(weekStart, 6);
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const [company, departments, employees, shifts, timeOffRows] = await Promise.all([
    getCompanyProfile(companyId),
    listDepartments(companyId),
    listEmployees(companyId),
    listShifts(companyId, weekStart, weekEnd),
    sql<{ employee_id: number; starts_on: string; ends_on: string }>(
      `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on
       from pto_requests
       where company_id = $1 and status = 'approved' and starts_on <= $3 and ends_on >= $2`,
      [companyId, weekStart, weekEnd],
    ),
  ]);
  const timeOff = timeOffRows.map((row) => ({
    employeeId: Number(row.employee_id),
    startsOn: String(row.starts_on).slice(0, 10),
    endsOn: String(row.ends_on).slice(0, 10),
  }));
  const live = activeShifts(shifts);
  const rules = coverageRulesFor(company.industry, departments);
  const staffing = departments.map((department) => {
    const rule = rules.find((item) => item.department === department.name);
    const requiredHeadcount = rule?.min ?? 0;
    const requiredHours = rule ? roundHours(rule.min * hoursBetween(rule.start, rule.end) * days.length) : 0;
    const dayRows = days.map((date) => {
      const dayShifts = live.filter((shift) => shift.date === date && shift.departmentId === department.id);
      const scheduledHeadcount = new Set(dayShifts.map((shift) => shift.employeeId)).size;
      const scheduledHours = roundHours(dayShifts.reduce((sum, shift) => sum + hoursBetween(shift.startTime, shift.endTime), 0));
      const status =
        scheduledHeadcount < requiredHeadcount ? "Under" : scheduledHeadcount > requiredHeadcount ? "Over" : "On Target";
      return { date, scheduledHeadcount, scheduledHours, requiredHeadcount, status };
    });
    const scheduledHours = roundHours(dayRows.reduce((sum, row) => sum + row.scheduledHours, 0));
    const underDays = dayRows.filter((row) => row.status === "Under").length;
    const overDays = dayRows.filter((row) => row.status === "Over").length;
    return {
      departmentId: department.id,
      departmentName: department.name,
      requiredHeadcount,
      requiredHours,
      scheduledHours,
      underDays,
      overDays,
      status: underDays > 0 ? "Under" : overDays > 0 ? "Over" : "On Target",
      days: dayRows,
    };
  });

  const [forecast, audit, incidents, settings, openShifts, reviews, templates] = await Promise.all([
    buildLaborForecast({
      companyId,
      industry: company.industry,
      days,
      departments,
      employees,
      shifts,
      timeOff,
    }),
    listScheduleAudit(companyId),
    listFairSchedulingIncidents(companyId),
    getFairSchedulingSettings(companyId),
    listOpenShifts(companyId, weekStart, weekEnd),
    listClaimReviews(companyId),
    sql<{ id: number; name: string; pattern: string }>(
      "select id, name, pattern from rotation_templates where company_id = $1 order by id",
      [companyId],
    ),
  ]);

  return {
    weekStart,
    weekEnd,
    days,
    departments,
    employees: employees
      .filter((employee) => employee.status === "active")
      .map((employee) => ({
        id: employee.id,
        name: `${employee.firstName} ${employee.lastName}`,
        role: employee.role,
        departmentId: employee.departmentId,
        departmentName: employee.departmentName,
      })),
    staffing,
    forecast,
    audit,
    incidents,
    settings,
    openShifts,
    reviews,
    templates: templates.map((row) => ({ id: Number(row.id), name: row.name, pattern: row.pattern })),
    shifts,
  };
}

export async function postOpenShift(
  viewer: CompanyViewer,
  input: { departmentId: number; date: string; startTime: string; endTime: string; shiftType?: string; notes?: string },
) {
  const department = (await listDepartments(viewer.companyId)).find((row) => row.id === input.departmentId);
  if (!department) throw new HttpError(400, "Department was not found.");
  const inserted = await sql<{ id: number }>(
    `insert into open_shifts (company_id, department_id, shift_date, start_time, end_time, shift_type, notes, status, posted_by_sub, posted_by_name)
     values ($1, $2, $3, $4, $5, $6, $7, 'open', $8, $9)
     returning id`,
    [
      viewer.companyId,
      input.departmentId,
      input.date,
      input.startTime,
      input.endTime,
      input.shiftType === "on_call" ? "on_call" : "standard",
      input.notes ?? "",
      viewer.sub,
      viewer.name || "Manager",
    ],
  );
  await writeScheduleAudit({
    viewer,
    action: "post",
    shiftId: inserted[0]?.id,
    reason: "Posted open shift",
    after: input,
  });
  return listOpenShifts(viewer.companyId);
}

export async function floatStaff(
  viewer: CompanyViewer,
  input: {
    employeeId: number;
    targetDepartmentId: number;
    date: string;
    startTime: string;
    endTime: string;
    reason?: string;
  },
) {
  const employee = await getEmployee(viewer.companyId, input.employeeId);
  if (!employee) throw new HttpError(400, "Employee was not found.");
  const department = (await listDepartments(viewer.companyId)).find((row) => row.id === input.targetDepartmentId);
  if (!department) throw new HttpError(400, "Target team was not found.");
  const existing = (await listShifts(viewer.companyId, input.date, input.date)).find(
    (shift) => shift.employeeId === input.employeeId && shift.status !== "cancelled",
  );
  let shiftId: number;
  if (existing) {
    await sql("update shifts set department_id = $1, start_time = $2, end_time = $3, updated_at = now() where id = $4", [
      input.targetDepartmentId,
      input.startTime,
      input.endTime,
      existing.id,
    ]);
    shiftId = existing.id;
  } else {
    const inserted = await sql<{ id: number }>(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, shift_type, status)
       values ($1, $2, $3, $4, $5, $6, false, 'standard', 'scheduled')
       returning id`,
      [input.employeeId, input.targetDepartmentId, input.date, input.startTime, input.endTime, "Cross-team float"],
    );
    shiftId = inserted[0].id;
  }
  const alert = await createScheduleChangeAlert({
    companyId: viewer.companyId,
    employeeId: input.employeeId,
    fromName: viewer.name || "System",
    detail: `Floated to ${department.name} on ${input.date} ${input.startTime}–${input.endTime}.`,
  });
  const reason = normalizeChangeReason(input.reason, "Operational Need");
  await recordFairSchedulingIncident({
    companyId: viewer.companyId,
    employeeId: input.employeeId,
    shiftId,
    changeType: existing ? "modified" : "added",
    reason,
    employeeInitiated: false,
    date: input.date,
    startTime: input.startTime,
    notifiedAt: alert.createdAt,
    actorName: viewer.name || "System",
  });
  await writeScheduleAudit({
    viewer,
    action: "float",
    shiftId,
    employeeId: input.employeeId,
    reason,
    before: existing ?? {},
    after: { departmentId: input.targetDepartmentId, date: input.date, startTime: input.startTime, endTime: input.endTime },
  });
  return getShift(viewer.companyId, shiftId);
}

export async function markUnplannedAbsence(
  viewer: CompanyViewer,
  input: { shiftId: number; fill: "float" | "billboard"; replacementEmployeeId?: number; reason?: string },
) {
  const shift = await getShift(viewer.companyId, input.shiftId);
  if (!shift) throw new HttpError(404, "Shift was not found.");
  await sql("update shifts set status = 'absent', updated_at = now() where id = $1", [shift.id]);
  const reason = normalizeChangeReason(input.reason, "Unplanned Absence");
  const alert = await createScheduleChangeAlert({
    companyId: viewer.companyId,
    employeeId: shift.employeeId,
    fromName: viewer.name || "System",
    detail: `Marked absent for ${shift.date} ${shift.startTime}–${shift.endTime}.`,
  });
  await recordFairSchedulingIncident({
    companyId: viewer.companyId,
    employeeId: shift.employeeId,
    shiftId: shift.id,
    changeType: "cancelled",
    reason,
    employeeInitiated: false,
    date: shift.date,
    startTime: shift.startTime,
    notifiedAt: alert.createdAt,
    actorName: viewer.name || "System",
  });
  await writeScheduleAudit({
    viewer,
    action: "absence",
    shiftId: shift.id,
    employeeId: shift.employeeId,
    reason,
    before: shift,
    after: { status: "absent", fill: input.fill },
  });

  if (input.fill === "float" && input.replacementEmployeeId) {
    await floatStaff(viewer, {
      employeeId: input.replacementEmployeeId,
      targetDepartmentId: shift.departmentId,
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      reason,
    });
  } else {
    await postOpenShift(viewer, {
      departmentId: shift.departmentId,
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      shiftType: shift.shiftType,
      notes: `Coverage for unplanned absence of ${shift.employeeName}`,
    });
  }
  return getShift(viewer.companyId, shift.id);
}

export async function applyRotation(
  viewer: CompanyViewer,
  input: { templateId: number; employeeIds: number[]; weekStart: string; reason?: string },
) {
  const template = (
    await sql<{ id: number; pattern: string }>(
      "select id, pattern from rotation_templates where id = $1 and company_id = $2",
      [input.templateId, viewer.companyId],
    )
  )[0];
  if (!template) throw new HttpError(404, "Rotation template was not found.");
  const pattern = JSON.parse(template.pattern) as Array<{ dayOffset: number; start: string; end: string; shiftType?: string }>;
  const created: number[] = [];
  for (const employeeId of input.employeeIds) {
    const employee = await getEmployee(viewer.companyId, employeeId);
    if (!employee || employee.status !== "active") continue;
    for (const slot of pattern) {
      const date = addDays(input.weekStart, slot.dayOffset);
      const existing = (await listShifts(viewer.companyId, date, date)).some(
        (shift) => shift.employeeId === employeeId && shift.status !== "cancelled",
      );
      if (existing) continue;
      const inserted = await sql<{ id: number }>(
        `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, shift_type, status)
         values ($1, $2, $3, $4, $5, $6, false, $7, 'scheduled')
         returning id`,
        [
          employeeId,
          employee.departmentId,
          date,
          slot.start,
          slot.end,
          "Rotation template",
          slot.shiftType === "on_call" ? "on_call" : "standard",
        ],
      );
      const shiftId = inserted[0]?.id;
      if (!shiftId) continue;
      created.push(shiftId);
      const alert = await createScheduleChangeAlert({
        companyId: viewer.companyId,
        employeeId,
        fromName: viewer.name || "System",
        detail: scheduleChangeDetail({ action: "added", date, startTime: slot.start, endTime: slot.end }),
      });
      await recordFairSchedulingIncident({
        companyId: viewer.companyId,
        employeeId,
        shiftId,
        changeType: "added",
        reason: normalizeChangeReason(input.reason),
        employeeInitiated: false,
        date,
        startTime: slot.start,
        notifiedAt: alert.createdAt,
        actorName: viewer.name || "System",
      });
    }
  }
  await writeScheduleAudit({
    viewer,
    action: "rotation",
    reason: normalizeChangeReason(input.reason),
    after: { templateId: input.templateId, employeeIds: input.employeeIds, created },
  });
  return { createdCount: created.length };
}

async function assignOpenShift(companyId: number, openShiftId: number, employeeId: number) {
  const open = (await listOpenShifts(companyId)).find((row) => row.id === openShiftId);
  if (!open || open.status !== "open") throw new HttpError(404, "That open shift is no longer available.");
  const employee = await getEmployee(companyId, employeeId);
  if (!employee) throw new HttpError(400, "Employee was not found.");
  const inserted = await sql<{ id: number }>(
    `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, shift_type, status)
     values ($1, $2, $3, $4, $5, $6, false, $7, 'scheduled')
     returning id`,
    [employeeId, open.departmentId, open.date, open.startTime, open.endTime, open.notes, open.shiftType === "on_call" ? "on_call" : "standard"],
  );
  await sql(
    "update open_shifts set status = 'filled', claimed_by_employee_id = $1 where id = $2",
    [employeeId, openShiftId],
  );
  return { shiftId: inserted[0].id, open };
}

export async function claimOpenShift(viewer: CompanyViewer, openShiftId: number) {
  if (viewer.employeeId == null) throw new HttpError(403, "Link your staff record before claiming a shift.");
  const open = (await listOpenShifts(viewer.companyId)).find((row) => row.id === openShiftId);
  if (!open || open.status !== "open") throw new HttpError(404, "That open shift is no longer available.");
  const violations = await checkScheduleCompliance({
    companyId: viewer.companyId,
    employeeId: viewer.employeeId,
    date: open.date,
    startTime: open.startTime,
    endTime: open.endTime,
  });
  if (violations.length > 0) {
    await sql(
      `insert into shift_claim_reviews (company_id, open_shift_id, employee_id, kind, status, violations)
       values ($1, $2, $3, 'claim', 'pending', $4)`,
      [viewer.companyId, openShiftId, viewer.employeeId, JSON.stringify(violations.map((item) => item.message))],
    );
    await sql("update open_shifts set status = 'pending_review', claimed_by_employee_id = $1 where id = $2", [
      viewer.employeeId,
      openShiftId,
    ]);
    return { status: "pending_review" as const, violations: violations.map((item) => item.message) };
  }
  const assigned = await assignOpenShift(viewer.companyId, openShiftId, viewer.employeeId);
  const alert = await createScheduleChangeAlert({
    companyId: viewer.companyId,
    employeeId: viewer.employeeId,
    fromName: viewer.name || "System",
    detail: scheduleChangeDetail({ action: "added", date: open.date, startTime: open.startTime, endTime: open.endTime }),
  });
  await recordFairSchedulingIncident({
    companyId: viewer.companyId,
    employeeId: viewer.employeeId,
    shiftId: assigned.shiftId,
    changeType: "added",
    reason: "Employee Requested",
    employeeInitiated: true,
    date: open.date,
    startTime: open.startTime,
    notifiedAt: alert.createdAt,
    actorName: viewer.name || "Employee",
  });
  await writeScheduleAudit({
    viewer,
    action: "claim",
    shiftId: assigned.shiftId,
    employeeId: viewer.employeeId,
    reason: "Employee Requested",
    after: open,
  });
  return { status: "filled" as const, violations: [] as string[] };
}

export async function decideClaimReview(viewer: CompanyViewer, reviewId: number, approve: boolean) {
  const review = (await listClaimReviews(viewer.companyId)).find((row) => row.id === reviewId);
  if (!review || review.status !== "pending") throw new HttpError(404, "That claim review was not found.");
  if (!approve) {
    await sql("update shift_claim_reviews set status = 'declined' where id = $1", [reviewId]);
    if (review.openShiftId) {
      await sql("update open_shifts set status = 'open', claimed_by_employee_id = null where id = $1", [review.openShiftId]);
    }
    return { status: "declined" as const };
  }
  if (review.openShiftId) {
    await sql("update open_shifts set status = 'open' where id = $1", [review.openShiftId]);
    const assigned = await assignOpenShift(viewer.companyId, review.openShiftId, review.employeeId);
    await createScheduleChangeAlert({
      companyId: viewer.companyId,
      employeeId: review.employeeId,
      fromName: viewer.name || "System",
      detail: scheduleChangeDetail({
        action: "added",
        date: assigned.open.date,
        startTime: assigned.open.startTime,
        endTime: assigned.open.endTime,
      }),
    });
  }
  await sql("update shift_claim_reviews set status = 'approved' where id = $1", [reviewId]);
  await writeScheduleAudit({
    viewer,
    action: "claim",
    employeeId: review.employeeId,
    reason: "Manager approved flagged claim",
    after: review,
  });
  return { status: "approved" as const };
}

export async function copyPreviousWeek(viewer: CompanyViewer, weekStart: string) {
  const previousStart = addDays(weekStart, -7);
  const previousEnd = addDays(weekStart, -1);
  const weekEnd = addDays(weekStart, 6);
  const [previous, current] = await Promise.all([
    listShifts(viewer.companyId, previousStart, previousEnd),
    listShifts(viewer.companyId, weekStart, weekEnd),
  ]);
  let created = 0;
  for (const shift of previous.filter((row) => row.status !== "cancelled" && row.status !== "absent")) {
    const date = addDays(shift.date, 7);
    const exists = current.some(
      (row) => row.employeeId === shift.employeeId && row.date === date && row.status !== "cancelled",
    );
    if (exists) continue;
    const inserted = await sql<{ id: number }>(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, shift_type, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled')
       returning id`,
      [
        shift.employeeId,
        shift.departmentId,
        date,
        shift.startTime,
        shift.endTime,
        shift.notes,
        Boolean(shift.overnight),
        shift.shiftType === "on_call" ? "on_call" : "standard",
      ],
    );
    const shiftId = inserted[0]?.id;
    if (!shiftId) continue;
    created += 1;
    const alert = await createScheduleChangeAlert({
      companyId: viewer.companyId,
      employeeId: shift.employeeId,
      fromName: viewer.name || "System",
      detail: scheduleChangeDetail({ action: "added", date, startTime: shift.startTime, endTime: shift.endTime }),
    });
    await recordShiftMutation({
      viewer,
      action: "create",
      shiftId,
      employeeId: shift.employeeId,
      date,
      startTime: shift.startTime,
      reason: "Operational Need",
      after: { copiedFrom: shift.id, date, startTime: shift.startTime, endTime: shift.endTime },
      notifiedAt: alert.createdAt,
      changeType: "added",
    });
  }
  await writeScheduleAudit({
    viewer,
    action: "create",
    reason: "Copied previous week",
    after: { weekStart, created },
  });
  return { createdCount: created };
}

export async function recordShiftMutation(input: {
  viewer: CompanyViewer;
  action: "create" | "edit" | "reassign" | "cancel";
  shiftId: number;
  employeeId: number;
  date: string;
  startTime: string;
  reason?: string;
  employeeInitiated?: boolean;
  before?: unknown;
  after?: unknown;
  notifiedAt: string;
  changeType: "added" | "modified" | "cancelled";
}) {
  const reason = normalizeChangeReason(input.reason, input.employeeInitiated ? "Employee Requested" : "Operational Need");
  await writeScheduleAudit({
    viewer: input.viewer,
    action: input.action,
    shiftId: input.shiftId,
    employeeId: input.employeeId,
    reason,
    before: input.before,
    after: input.after,
  });
  await recordFairSchedulingIncident({
    companyId: input.viewer.companyId,
    employeeId: input.employeeId,
    shiftId: input.shiftId,
    changeType: input.changeType,
    reason,
    employeeInitiated: Boolean(input.employeeInitiated),
    date: input.date,
    startTime: input.startTime,
    notifiedAt: input.notifiedAt,
    actorName: input.viewer.name || "System",
  });
}

export { previewAutoAssign, applyAutoAssign };
