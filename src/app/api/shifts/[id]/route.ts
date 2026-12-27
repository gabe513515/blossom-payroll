import { requireManager } from "@/lib/access";
import { sql } from "@/lib/db";
import { createScheduleChangeAlert, scheduleChangeDetail } from "@/lib/employee-alerts";
import { getEmployee, getShift } from "@/lib/queries";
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

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Shift");
    const existing = await getShift(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Shift was not found.");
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
    const shiftType = body.shiftType === "on_call" ? "on_call" : existing.shiftType === "on_call" ? "on_call" : "standard";
    const reason = optionalString(body.reason, "Reason", 80);

    await sql(
      `update shifts
       set employee_id = $1, department_id = $2, shift_date = $3, start_time = $4, end_time = $5,
           notes = $6, overnight = $7, shift_type = $8, updated_at = now()
       where id = $9`,
      [employeeId, employee.departmentId, date, startTime, endTime, notes, overnight, shiftType, id],
    );
    const fromName = manager.name || "System";
    let notifiedAt = new Date().toISOString();
    if (existing.employeeId !== employeeId) {
      await createScheduleChangeAlert({
        companyId: manager.companyId,
        employeeId: existing.employeeId,
        fromName,
        detail: scheduleChangeDetail({
          action: "removed",
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
        }),
      });
      const alert = await createScheduleChangeAlert({
        companyId: manager.companyId,
        employeeId,
        fromName,
        detail: scheduleChangeDetail({ action: "added", date, startTime, endTime }),
      });
      notifiedAt = alert.createdAt;
    } else {
      const alert = await createScheduleChangeAlert({
        companyId: manager.companyId,
        employeeId,
        fromName,
        detail: scheduleChangeDetail({
          action: "updated",
          date,
          startTime,
          endTime,
          previousDate: existing.date,
          previousStart: existing.startTime,
          previousEnd: existing.endTime,
        }),
      });
      notifiedAt = alert.createdAt;
    }
    await recordShiftMutation({
      viewer: manager,
      action: existing.employeeId !== employeeId ? "reassign" : "edit",
      shiftId: id,
      employeeId,
      date,
      startTime,
      reason,
      before: existing,
      after: { employeeId, date, startTime, endTime, shiftType },
      notifiedAt,
      changeType: "modified",
    });
    return Response.json({ shift: await getShift(manager.companyId, id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Shift");
    const existing = await getShift(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Shift was not found.");
    await sql("delete from shifts where id = $1", [id]);
    const alert = await createScheduleChangeAlert({
      companyId: manager.companyId,
      employeeId: existing.employeeId,
      fromName: manager.name || "System",
      detail: scheduleChangeDetail({
        action: "removed",
        date: existing.date,
        startTime: existing.startTime,
        endTime: existing.endTime,
      }),
    });
    await recordShiftMutation({
      viewer: manager,
      action: "cancel",
      shiftId: id,
      employeeId: existing.employeeId,
      date: existing.date,
      startTime: existing.startTime,
      before: existing,
      after: {},
      notifiedAt: alert.createdAt,
      changeType: "cancelled",
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
