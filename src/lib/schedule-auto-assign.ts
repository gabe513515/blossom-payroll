import type { CompanyViewer } from "./access";
import { addDays } from "./dates";
import { sql } from "./db";
import { createScheduleChangeAlert, scheduleChangeDetail } from "./employee-alerts";
import { recordFairSchedulingIncident } from "./fair-scheduling";
import { coverageRulesFor, findCoverageGaps, roundHours } from "./labor";
import { getCompanyProfile, getEmployee, listDepartments, listEmployees, listShifts } from "./queries";
import { writeScheduleAudit } from "./schedule-audit";
import { checkScheduleCompliance } from "./schedule-compliance";
import { activeShifts } from "./labor-forecast";
import { HttpError } from "./validate";

export type ProposedAssignment = {
  employeeId: number;
  employeeName: string;
  departmentId: number;
  departmentName: string;
  date: string;
  startTime: string;
  endTime: string;
  hours: number;
  crossTeam: boolean;
  notes: string[];
};

export type AutoAssignPreview = {
  assignments: ProposedAssignment[];
  coverageBefore: number;
  coverageAfter: number;
  coverageImprovement: number;
  hoursAdded: number;
  flagged: number;
};

function coverageScore(gapCount: number, ruleCount: number) {
  if (ruleCount <= 0) return 100;
  return Math.max(0, Math.round((1 - gapCount / ruleCount) * 100));
}

export async function previewAutoAssign(input: {
  companyId: number;
  weekStart: string;
  allowCrossTeam: boolean;
}): Promise<AutoAssignPreview> {
  const weekEnd = addDays(input.weekStart, 6);
  const days = Array.from({ length: 7 }, (_, index) => addDays(input.weekStart, index));
  const [company, departments, employees, shifts, timeOff] = await Promise.all([
    getCompanyProfile(input.companyId),
    listDepartments(input.companyId),
    listEmployees(input.companyId),
    listShifts(input.companyId, weekStartSafe(input.weekStart), weekEnd),
    sql<{ employee_id: number; starts_on: string; ends_on: string }>(
      `select employee_id, starts_on::text as starts_on, ends_on::text as ends_on
       from pto_requests
       where company_id = $1 and status = 'approved' and starts_on <= $3 and ends_on >= $2`,
      [input.companyId, input.weekStart, weekEnd],
    ),
  ]);
  const rules = coverageRulesFor(company.industry, departments);
  const live = activeShifts(shifts);
  const gaps = findCoverageGaps(live, days, rules);
  const assignments: ProposedAssignment[] = [];
  const projected = [...live];

  const candidates = employees
    .filter((employee) => employee.status === "active")
    .sort((a, b) => a.id - b.id);

  for (const gap of gaps) {
    const department = departments.find((row) => row.name === gap.department);
    if (!department) continue;
    const ranked = [...candidates].sort((a, b) => {
      const aHome = a.departmentId === department.id ? 0 : 1;
      const bHome = b.departmentId === department.id ? 0 : 1;
      if (aHome !== bHome) return aHome - bHome;
      const aHours = projected.filter((shift) => shift.employeeId === a.id).length;
      const bHours = projected.filter((shift) => shift.employeeId === b.id).length;
      return aHours - bHours || a.id - b.id;
    });

    for (const employee of ranked) {
      if (!input.allowCrossTeam && employee.departmentId !== department.id) continue;
      const off = timeOff.some(
        (row) =>
          Number(row.employee_id) === employee.id &&
          String(row.starts_on).slice(0, 10) <= gap.date &&
          String(row.ends_on).slice(0, 10) >= gap.date,
      );
      if (off) continue;
      const violations = await checkScheduleCompliance({
        companyId: input.companyId,
        employeeId: employee.id,
        date: gap.date,
        startTime: gap.startTime,
        endTime: gap.endTime,
      });
      if (violations.length > 0) continue;
      if (projected.some((shift) => shift.employeeId === employee.id && shift.date === gap.date && shift.startTime === gap.startTime)) {
        continue;
      }
      const hours = roundHours(
        (Number(gap.endTime.slice(0, 2)) * 60 + Number(gap.endTime.slice(3, 5)) -
          (Number(gap.startTime.slice(0, 2)) * 60 + Number(gap.startTime.slice(3, 5)))) /
          60,
      );
      const proposal: ProposedAssignment = {
        employeeId: employee.id,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        departmentId: department.id,
        departmentName: department.name,
        date: gap.date,
        startTime: gap.startTime,
        endTime: gap.endTime,
        hours,
        crossTeam: employee.departmentId !== department.id,
        notes: employee.departmentId !== department.id ? ["Cross-team float"] : [],
      };
      assignments.push(proposal);
      projected.push({
        id: -assignments.length,
        employeeId: employee.id,
        departmentId: department.id,
        date: gap.date,
        startTime: gap.startTime,
        endTime: gap.endTime,
        notes: "",
        employeeName: proposal.employeeName,
        role: employee.role,
        departmentName: department.name,
        departmentColor: department.color,
        status: "scheduled",
        shiftType: "standard",
      });
      break;
    }
  }

  const afterGaps = findCoverageGaps(projected, days, rules);
  const slotCount = days.length * Math.max(rules.length, 1);
  const coverageBefore = coverageScore(gaps.length, slotCount);
  const coverageAfter = coverageScore(afterGaps.length, slotCount);
  return {
    assignments,
    coverageBefore,
    coverageAfter,
    coverageImprovement: Math.max(0, coverageAfter - coverageBefore),
    hoursAdded: roundHours(assignments.reduce((sum, row) => sum + row.hours, 0)),
    flagged: assignments.filter((row) => row.notes.length > 0).length,
  };
}

export async function applyAutoAssign(input: {
  viewer: CompanyViewer;
  weekStart: string;
  allowCrossTeam: boolean;
  reason?: string;
}) {
  const preview = await previewAutoAssign({
    companyId: input.viewer.companyId,
    weekStart: input.weekStart,
    allowCrossTeam: input.allowCrossTeam,
  });
  const created: number[] = [];
  for (const assignment of preview.assignments) {
    const employee = await getEmployee(input.viewer.companyId, assignment.employeeId);
    if (!employee) continue;
    const inserted = await sql<{ id: number }>(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, shift_type, status)
       values ($1, $2, $3, $4, $5, $6, false, 'standard', 'scheduled')
       returning id`,
      [
        assignment.employeeId,
        assignment.departmentId,
        assignment.date,
        assignment.startTime,
        assignment.endTime,
        assignment.crossTeam ? "Auto-assigned cross-team float" : "Auto-assigned coverage fill",
      ],
    );
    const shiftId = inserted[0]?.id;
    if (!shiftId) continue;
    created.push(shiftId);
    const alert = await createScheduleChangeAlert({
      companyId: input.viewer.companyId,
      employeeId: assignment.employeeId,
      fromName: input.viewer.name || "System",
      detail: scheduleChangeDetail({
        action: "added",
        date: assignment.date,
        startTime: assignment.startTime,
        endTime: assignment.endTime,
      }),
    });
    await recordFairSchedulingIncident({
      companyId: input.viewer.companyId,
      employeeId: assignment.employeeId,
      shiftId,
      changeType: "added",
      reason: input.reason || "Operational Need",
      employeeInitiated: false,
      date: assignment.date,
      startTime: assignment.startTime,
      notifiedAt: alert.createdAt,
      actorName: input.viewer.name || "System",
    });
    await writeScheduleAudit({
      viewer: input.viewer,
      action: "auto_assign",
      shiftId,
      employeeId: assignment.employeeId,
      reason: input.reason || "Operational Need",
      after: assignment,
    });
  }
  if (created.length === 0 && preview.assignments.length > 0) {
    throw new HttpError(500, "Auto-assign could not persist the proposed shifts.");
  }
  return { ...preview, createdCount: created.length };
}

function weekStartSafe(weekStart: string) {
  return weekStart;
}
