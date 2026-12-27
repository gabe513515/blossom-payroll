import type { CompanyViewer } from "./access";
import { listComplianceAlerts } from "./alerts";
import { holidayLabel, segmentsForShift } from "./clock-format";
import type { ClockHomePayload, ClockMessage } from "./clock-types";
import { addDays, businessToday } from "./dates";
import { sql } from "./db";
import { listEmployeeAlerts } from "./employee-alerts";
import { currentPunchState } from "./punches";
import { getEmployee, listShifts } from "./queries";
import { listShiftBoard } from "./shift-board";
import { getTimekeepingConfig, mealCopy } from "./timekeeping";

export type { ClockHomePayload, ClockMessage };

export async function loadClockHome(viewer: CompanyViewer): Promise<ClockHomePayload> {
  const config = await getTimekeepingConfig(viewer.companyId);
  const today = businessToday(config.timezone);
  const holiday = holidayLabel(today);

  if (viewer.employeeId == null) {
    const alerts = await listComplianceAlerts(viewer.companyId, null);
    return {
      linked: false,
      today,
      timezone: config.timezone,
      employee: null,
      state: null,
      punches: [],
      mealCopy: mealCopy(config),
      geofenceRequired: config.geofenceRequired,
      gpsNoticeAcknowledged: true,
      holidayLabel: holiday,
      dayLabel: holiday,
      ptoToday: null,
      shifts: [],
      segments: [],
      messages: alerts.slice(0, 12).map((alert) => ({
        id: alert.id,
        title: alert.title,
        detail: alert.detail,
        href: alert.href,
      })),
    };
  }

  const employeeId = viewer.employeeId;
  const yesterday = addDays(today, -1);
  const [employee, state, punches, notice, shifts, ptoRows, documents, alerts, board, inbox] = await Promise.all([
    getEmployee(viewer.companyId, employeeId),
    currentPunchState(viewer.companyId, employeeId),
    sql<{ punch_type: string; punched_at: string }>(
      `select punch_type, punched_at::text as punched_at
       from time_punches
       where company_id = $1 and employee_id = $2 and work_date = $3
       order by punched_at, id`,
      [viewer.companyId, employeeId, today],
    ),
    sql<{ gps_notice_acknowledged_at: string | null }>(
      "select gps_notice_acknowledged_at::text as gps_notice_acknowledged_at from employees where id = $1 and company_id = $2",
      [employeeId, viewer.companyId],
    ),
    listShifts(viewer.companyId, yesterday, today),
    sql<{ status: string; hours: string | number; starts_on: string; ends_on: string }>(
      `select status, hours, starts_on::text as starts_on, ends_on::text as ends_on
       from pto_requests
       where company_id = $1 and employee_id = $2
       order by starts_on desc, id desc`,
      [viewer.companyId, employeeId],
    ),
    sql<{ id: number; title: string; category: string }>(
      `select d.id, d.title, d.category
       from company_documents d
       where d.company_id = $1
         and d.requires_ack = true
         and not exists (
           select 1 from document_acknowledgments a
           where a.document_id = d.id and a.employee_id = $2
         )
       order by d.title`,
      [viewer.companyId, employeeId],
    ),
    listComplianceAlerts(viewer.companyId, employeeId),
    listShiftBoard(viewer.companyId).catch(() => null),
    listEmployeeAlerts(viewer.companyId, employeeId),
  ]);

  const todayShifts = shifts
    .filter((shift) => shift.employeeId === employeeId)
    .filter((shift) => shift.date === today || (shift.date === yesterday && Boolean(shift.overnight)))
    .map((shift) => ({
      id: shift.id,
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      overnight: shift.overnight,
      notes: shift.notes,
      role: shift.role,
      departmentName: shift.departmentName,
    }));

  const ptoTodayRow = ptoRows.find((row) => {
    const start = String(row.starts_on).slice(0, 10);
    const end = String(row.ends_on).slice(0, 10);
    return row.status === "approved" && start <= today && end >= today;
  });
  const ptoToday = ptoTodayRow
    ? { status: ptoTodayRow.status, hours: Number(ptoTodayRow.hours ?? 0) }
    : null;

  const messages: ClockMessage[] = [];
  for (const alert of inbox.alerts.filter((item) => !item.read)) {
    messages.push({
      id: `schedule-${alert.id}`,
      title: alert.subject,
      detail: alert.detail,
      href: "/notifications",
    });
  }
  for (const alert of alerts) {
    messages.push({ id: `alert-${alert.id}`, title: alert.title, detail: alert.detail, href: alert.href });
  }
  for (const doc of documents) {
    messages.push({
      id: `doc-${doc.id}`,
      title: "Document needs acknowledgment",
      detail: `${doc.title}${doc.category ? ` · ${doc.category}` : ""}`,
      href: "/my-pay",
    });
  }
  for (const row of ptoRows) {
    const start = String(row.starts_on).slice(0, 10);
    const end = String(row.ends_on).slice(0, 10);
    if (row.status === "pending") {
      messages.push({
        id: `pto-pending-${start}-${end}`,
        title: "Time-off request pending",
        detail: `${start} to ${end} is waiting for a manager decision.`,
        href: "/pto",
      });
    } else if ((row.status === "approved" || row.status === "declined") && end >= addDays(today, -14)) {
      messages.push({
        id: `pto-${row.status}-${start}-${end}`,
        title: row.status === "approved" ? "Time off approved" : "Time off declined",
        detail: `${start} to ${end} was ${row.status}.`,
        href: "/pto",
      });
    }
  }
  if (board?.settings.enabled) {
    for (const drop of board.openDrops) {
      if (drop.fromEmployeeId === employeeId) {
        messages.push({
          id: `drop-${drop.id}`,
          title: "Your shift is on the open board",
          detail: `${drop.shiftDate} ${drop.startTime}–${drop.endTime} is waiting for a pickup.`,
          href: "/schedule",
        });
      } else {
        messages.push({
          id: `open-drop-${drop.id}`,
          title: "Open shift available",
          detail: `${drop.fromEmployeeName} dropped ${drop.shiftDate} ${drop.startTime}–${drop.endTime}.`,
          href: "/schedule",
        });
      }
    }
    for (const swap of board.pendingSwaps) {
      if (swap.fromEmployeeId !== employeeId && swap.toEmployeeId !== employeeId) continue;
      messages.push({
        id: `swap-${swap.id}`,
        title: "Shift swap needs attention",
        detail: `${swap.fromEmployeeName} ↔ ${swap.toEmployeeName || "a teammate"} · ${swap.status}`,
        href: "/schedule",
      });
    }
  }

  const dayLabel = ptoToday ? "PTO" : holiday;
  const segments = todayShifts.flatMap((shift) => segmentsForShift(shift, config));

  return {
    linked: true,
    today,
    timezone: config.timezone,
    employee: employee
      ? {
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`.trim(),
          role: employee.role,
          departmentName: employee.departmentName,
        }
      : null,
    state: {
      lastPunch: state.lastPunch,
      lastPunchAt: state.lastPunchAt,
      clockedIn: state.clockedIn,
      onMeal: state.onMeal,
      onBreak: state.onBreak,
    },
    punches: punches.map((row) => ({ type: row.punch_type, at: row.punched_at })),
    mealCopy: mealCopy(config),
    geofenceRequired: config.geofenceRequired,
    gpsNoticeAcknowledged: Boolean(notice[0]?.gps_notice_acknowledged_at),
    holidayLabel: holiday,
    dayLabel,
    ptoToday,
    shifts: todayShifts,
    segments,
    messages,
  };
}
