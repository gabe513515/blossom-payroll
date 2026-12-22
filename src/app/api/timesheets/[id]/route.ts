import { hidePay, requireApprover, runsPayroll, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { getTimesheet } from "@/lib/queries";
import {
  asRecord,
  assertTimeOrder,
  HttpError,
  jsonError,
  optionalString,
  requiredId,
  requiredNumber,
  requiredTime,
  timesheetStatus,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Timesheet");
    const existing = await getTimesheet(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Timesheet was not found.");
    const body = asRecord(await request.json());
    if (
      manager.employeeId != null &&
      existing.employeeId === manager.employeeId &&
      (body.status === "approved" || body.status === "flagged")
    ) {
      throw new HttpError(403, "You cannot approve or flag your own timesheet.");
    }
    const payroll = manager.role === "admin" || manager.role === "specialist";
    const clockIn = !payroll || body.clockIn == null ? existing.clockIn : requiredTime(body.clockIn, "Clock in");
    const clockOut = !payroll || body.clockOut == null ? existing.clockOut : requiredTime(body.clockOut, "Clock out");
    assertTimeOrder(clockIn, clockOut);
    const breakMinutes =
      !payroll || body.breakMinutes == null ? existing.breakMinutes : requiredNumber(body.breakMinutes, "Break");
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 240) {
      throw new HttpError(400, "Break must be a whole number of minutes from 0 to 240.");
    }
    const status = body.status == null ? existing.status : timesheetStatus(body.status);
    const managerNote =
      body.managerNote == null ? existing.managerNote : optionalString(body.managerNote, "Manager note", 500);
    const tips = !payroll || body.tips == null ? existing.tips : requiredNumber(body.tips, "Tips");
    if (tips < 0 || tips > 2000) throw new HttpError(400, "Tips must be between 0 and 2000.");

    await sql(
      `update timesheets
       set clock_in = $1, clock_out = $2, break_minutes = $3, status = $4, manager_note = $5, tips = $6, updated_at = now()
       where id = $7
         and employee_id in (select id from employees where company_id = $8)`,
      [clockIn, clockOut, breakMinutes, status, managerNote, tips, id, manager.companyId],
    );
    const timesheet = await getTimesheet(manager.companyId, id);
    const visible =
      timesheet && manager.role === "manager" ? { ...hidePay(timesheet), tips: 0 } : timesheet && !runsPayroll(manager.role) ? hidePay(timesheet) : timesheet;
    return viewerJson({ timesheet: visible });
  } catch (error) {
    return jsonError(error);
  }
}
