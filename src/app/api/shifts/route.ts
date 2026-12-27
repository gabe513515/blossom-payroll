import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { getCompanyProfile, getEmployee, getShift } from "@/lib/queries";
import { createScheduleChangeAlert, scheduleChangeDetail } from "@/lib/employee-alerts";
import { notifyEmployeeShiftPublished } from "@/lib/staff-notifications";
import { recordShiftMutation } from "@/lib/workforce-schedule";
import {
  asRecord,
  assertTimeOrder,
  HttpError,
  jsonError,
  optionalString,
  requiredDate,
  requiredId,
  requiredTime,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const employee = await getEmployee(manager.companyId, employeeId);
    if (!employee) throw new HttpError(400, "Employee was not found.");
    if (employee.status !== "active") throw new HttpError(400, "Only active employees can be scheduled.");
    const date = requiredDate(body.date, "Date");
    const startTime = requiredTime(body.startTime, "Start time");
    const endTime = requiredTime(body.endTime, "End time");
    assertTimeOrder(startTime, endTime);
    const notes = optionalString(body.notes, "Notes", 400);
    const overnight = endTime < startTime;
    const worksiteId = body.worksiteId == null || body.worksiteId === "" ? employee.worksiteId ?? null : Number(body.worksiteId);
    const shiftType = body.shiftType === "on_call" ? "on_call" : "standard";
    const reason = optionalString(body.reason, "Reason", 80);

    const inserted = await sql<{ id: number }>(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes, overnight, worksite_id, shift_type, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'scheduled')
       returning id`,
      [employeeId, employee.departmentId, date, startTime, endTime, notes, overnight, worksiteId, shiftType],
    );
    const alert = await createScheduleChangeAlert({
      companyId: manager.companyId,
      employeeId,
      fromName: manager.name || "System",
      detail: scheduleChangeDetail({ action: "added", date, startTime, endTime }),
    });
    await recordShiftMutation({
      viewer: manager,
      action: "create",
      shiftId: inserted[0].id,
      employeeId,
      date,
      startTime,
      reason,
      after: { employeeId, date, startTime, endTime, shiftType },
      notifiedAt: alert.createdAt,
      changeType: "added",
    });
    if (employee.email) {
      const company = await getCompanyProfile(manager.companyId).catch(() => null);
      void notifyEmployeeShiftPublished({
        to: employee.email,
        employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
        companyName: company?.name || "your employer",
        date,
        startTime,
        endTime,
        notes,
      });
    }
    return Response.json({ shift: await getShift(manager.companyId, inserted[0].id) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
