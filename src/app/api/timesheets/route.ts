import { hidePay, requireApprover, requireCompany, runsPayroll, seesTeam, viewerJson } from "@/lib/access";
import { appendPunchEditAudit, requireEditReason } from "@/lib/compliance";
import { businessToday, isIsoDate, payPeriodFor } from "@/lib/dates";
import { sql } from "@/lib/db";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, getEmployee, getTimesheet, listTimesheets } from "@/lib/queries";
import {
  asRecord,
  assertTimeOrder,
  HttpError,
  jsonError,
  optionalString,
  requiredDate,
  requiredId,
  requiredNumber,
  requiredTime,
  timesheetStatus,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const company = await getCompanyProfile(viewer.companyId);
    const fallback = payPeriodFor(businessToday(), asPayFrequency(company.pay_schedule));
    const start = url.searchParams.get("start") ?? fallback.start;
    const end = url.searchParams.get("end") ?? fallback.end;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const timesheets = await listTimesheets(viewer.companyId, start, end);
    const visible = seesTeam(viewer.role)
      ? timesheets
      : timesheets.filter((row) => row.employeeId === viewer.employeeId);
    return viewerJson({
      start,
      end,
      timesheets: runsPayroll(viewer.role)
        ? visible
        : visible.map((row) => (viewer.role === "manager" ? { ...hidePay(row), tips: 0 } : hidePay(row))),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * Add a timesheet (hours worked) for an employee.
 *
 * New companies start with no timesheets, and nothing else in the app created
 * them, so a company that signed up could schedule staff but never had approved
 * hours to run payroll on. Managers and company admins can record hours here.
 */
export async function POST(request: Request) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const employee = await getEmployee(manager.companyId, employeeId);
    if (!employee) throw new HttpError(400, "Employee was not found.");
    const workDate = requiredDate(body.workDate, "Work date");
    if (employee.status === "inactive") {
      throw new HttpError(400, "Inactive employees cannot have new timesheets added.");
    }
    if (employee.status === "terminated" && employee.terminatedAt && workDate > employee.terminatedAt) {
      throw new HttpError(400, "Cannot record hours after this employee's termination date.");
    }
    const clockIn = requiredTime(body.clockIn, "Clock in");
    const clockOut = requiredTime(body.clockOut, "Clock out");
    assertTimeOrder(clockIn, clockOut);
    const overnight = clockOut < clockIn;
    const breakMinutes = body.breakMinutes == null || body.breakMinutes === "" ? 0 : requiredNumber(body.breakMinutes, "Break");
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 240) {
      throw new HttpError(400, "Break must be a whole number of minutes from 0 to 240.");
    }
    const payroll = runsPayroll(manager.role);
    const cashTips = !payroll || body.cashTips == null || body.cashTips === "" ? 0 : requiredNumber(body.cashTips, "Cash tips");
    const chargedTips = !payroll || body.chargedTips == null || body.chargedTips === "" ? 0 : requiredNumber(body.chargedTips, "Charged tips");
    if (cashTips < 0 || cashTips > 2000) throw new HttpError(400, "Cash tips must be between 0 and 2000.");
    if (chargedTips < 0 || chargedTips > 2000) throw new HttpError(400, "Charged tips must be between 0 and 2000.");
    const explicitTips = !payroll || body.tips == null || body.tips === "" ? 0 : requiredNumber(body.tips, "Tips");
    const tips = cashTips + chargedTips > 0 ? Math.round((cashTips + chargedTips) * 100) / 100 : explicitTips;
    if (tips < 0 || tips > 4000) throw new HttpError(400, "Tips must be between 0 and 4000.");
    const status = body.status == null ? "pending" : timesheetStatus(body.status);
    if (manager.employeeId != null && manager.employeeId === employeeId && status !== "pending") {
      throw new HttpError(403, "You cannot approve or flag your own timesheet.");
    }
    const managerNote = optionalString(body.managerNote, "Manager note", 500);
    const editReason = requireEditReason(body.editReason ?? body.correctionReason);

    const duplicate = await sql<{ id: number }>(
      "select id from timesheets where employee_id = $1 and work_date = $2 and clock_in = $3 and clock_out = $4 limit 1",
      [employeeId, workDate, clockIn, clockOut],
    );
    if (duplicate[0]) throw new HttpError(409, "Those hours are already on this employee's timesheet for that day.");

    const shift = (
      await sql<{ id: number }>(
        "select id from shifts where employee_id = $1 and shift_date = $2 order by start_time limit 1",
        [employeeId, workDate],
      )
    )[0];

    const inserted = await sql<{ id: number }>(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, shift_id, tips, cash_tips, charged_tips, worksite_id, department_id, overnight)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       returning id`,
      [employeeId, workDate, clockIn, clockOut, breakMinutes, status, managerNote, shift?.id ?? null, tips, cashTips, chargedTips, employee.worksiteId ?? null, employee.departmentId ?? null, overnight],
    );
    await appendPunchEditAudit({
      viewer: manager,
      employeeId,
      timesheetId: inserted[0].id,
      action: "add",
      originalValue: {},
      newValue: { workDate, clockIn, clockOut, breakMinutes, status, managerNote },
      editReason,
    });
    return viewerJson({ timesheet: await getTimesheet(manager.companyId, inserted[0].id) }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
