import { hidePay, requireApprover, runsPayroll, viewerJson } from "@/lib/access";
import { extractIdempotencyKey, fingerprintPayload, withIdempotency } from "@/lib/idempotency";
import { writeAudit } from "@/lib/audit";
import { appendPunchEditAudit, requireEditReason } from "@/lib/compliance";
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
    const locked = await sql<{ authorization_status: string }>(
      "select coalesce(authorization_status, 'pending') as authorization_status from timesheets where id = $1",
      [id],
    );
    if (locked[0]?.authorization_status === "locked") {
      throw new HttpError(400, "This timesheet is locked. Unauthorize it before editing.");
    }
    const body = asRecord(await request.json());
    if (
      manager.employeeId != null &&
      existing.employeeId === manager.employeeId &&
      (body.status === "approved" || body.status === "flagged")
    ) {
      throw new HttpError(403, "You cannot approve or flag your own timesheet.");
    }
    const payroll = manager.role === "admin" || manager.role === "specialist";
    const missedFix = Boolean(existing.missedPunch) || !existing.clockOut;
    const canEditPunches = payroll || missedFix || manager.role === "manager";
    const clockIn = !canEditPunches || body.clockIn == null ? existing.clockIn : requiredTime(body.clockIn, "Clock in");
    const clockOut = !canEditPunches || body.clockOut == null ? existing.clockOut : requiredTime(body.clockOut, "Clock out");
    assertTimeOrder(clockIn, clockOut);
    const overnight = clockOut < clockIn;
    const breakMinutes =
      !payroll || body.breakMinutes == null ? existing.breakMinutes : requiredNumber(body.breakMinutes, "Break");
    const punchesChanged = clockIn !== existing.clockIn || clockOut !== existing.clockOut || breakMinutes !== existing.breakMinutes;
    const correctionReason = punchesChanged
      ? requireEditReason(body.editReason ?? body.correctionReason)
      : body.correctionReason == null && body.editReason == null
        ? existing.correctionReason ?? ""
        : optionalString(body.editReason ?? body.correctionReason, "Edit Reason", 300);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 240) {
      throw new HttpError(400, "Break must be a whole number of minutes from 0 to 240.");
    }
    const status = body.status == null ? existing.status : timesheetStatus(body.status);
    const managerNote =
      body.managerNote == null ? existing.managerNote : optionalString(body.managerNote, "Manager note", 500);
    const cashTips = !payroll || body.cashTips == null ? (existing.cashTips ?? 0) : requiredNumber(body.cashTips, "Cash tips");
    const chargedTips = !payroll || body.chargedTips == null ? (existing.chargedTips ?? 0) : requiredNumber(body.chargedTips, "Charged tips");
    if (cashTips < 0 || cashTips > 2000) throw new HttpError(400, "Cash tips must be between 0 and 2000.");
    if (chargedTips < 0 || chargedTips > 2000) throw new HttpError(400, "Charged tips must be between 0 and 2000.");
    const tips =
      body.cashTips != null || body.chargedTips != null
        ? Math.round((cashTips + chargedTips) * 100) / 100
        : !payroll || body.tips == null
          ? existing.tips
          : requiredNumber(body.tips, "Tips");
    if (tips < 0 || tips > 4000) throw new HttpError(400, "Tips must be between 0 and 4000.");

    const idemKey =
      extractIdempotencyKey(request) ??
      `ts:${manager.companyId}:${id}:${fingerprintPayload({ clockIn, clockOut, breakMinutes, status, managerNote, tips, correctionReason })}`;
    const idemResult = await withIdempotency({
      scope: "timesheet_patch",
      key: idemKey,
      ttlMs: 10_000,
      run: async () => {
        await sql(
          `update timesheets
           set clock_in = $1, clock_out = $2, break_minutes = $3, status = $4, manager_note = $5, tips = $6,
               cash_tips = $7, charged_tips = $8,
               overnight = $9, correction_reason = $10, missed_punch = false, updated_at = now()
           where id = $11
             and employee_id in (select id from employees where company_id = $12)`,
          [clockIn, clockOut, breakMinutes, status, managerNote, tips, cashTips, chargedTips, overnight, correctionReason, id, manager.companyId],
        );
        return { status: 200, body: { updated: true } };
      },
    });
    if (idemResult.replayed) {
      const timesheet = await getTimesheet(manager.companyId, id);
      const visible =
        timesheet && manager.role === "manager" ? { ...hidePay(timesheet), tips: 0 } : timesheet && !runsPayroll(manager.role) ? hidePay(timesheet) : timesheet;
      return viewerJson({ timesheet: visible, idempotentReplay: true });
    }
    await sql(
      `insert into timesheet_corrections (company_id, timesheet_id, actor_sub, actor_email, reason, old_values, new_values)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        manager.companyId,
        id,
        manager.sub,
        manager.email,
        correctionReason || managerNote || "Timesheet updated",
        JSON.stringify(existing),
        JSON.stringify({ clockIn, clockOut, breakMinutes, status, managerNote, tips }),
      ],
    );
    if (punchesChanged) {
      await appendPunchEditAudit({
        viewer: manager,
        employeeId: existing.employeeId,
        timesheetId: id,
        action: "edit",
        originalValue: {
          clockIn: existing.clockIn,
          clockOut: existing.clockOut,
          breakMinutes: existing.breakMinutes,
        },
        newValue: { clockIn, clockOut, breakMinutes, status },
        editReason: correctionReason,
      });
    } else {
      await writeAudit({
        companyId: manager.companyId,
        actorSub: manager.sub,
        actorEmail: manager.email,
        action: "correct",
        entityType: "timesheet",
        entityId: id,
        oldValues: existing,
        newValues: {
          clockIn,
          clockOut,
          breakMinutes,
          status,
          ...(manager.proxy
            ? { viaProxy: true, actingAs: manager.proxy.targetName, actingAsEmployeeId: manager.proxy.targetEmployeeId }
            : {}),
        },
      });
    }
    const timesheet = await getTimesheet(manager.companyId, id);
    const visible =
      timesheet && manager.role === "manager" ? { ...hidePay(timesheet), tips: 0 } : timesheet && !runsPayroll(manager.role) ? hidePay(timesheet) : timesheet;
    return viewerJson({ timesheet: visible });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireApprover(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Timesheet");
    const existing = await getTimesheet(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Timesheet was not found.");
    const locked = await sql<{ authorization_status: string }>(
      "select coalesce(authorization_status, 'pending') as authorization_status from timesheets where id = $1",
      [id],
    );
    if (locked[0]?.authorization_status === "locked") {
      throw new HttpError(400, "This timesheet is locked. Unauthorize it before deleting.");
    }
    const body = asRecord(await request.json().catch(() => ({})));
    const editReason = requireEditReason(body.editReason ?? body.correctionReason);
    await appendPunchEditAudit({
      viewer: manager,
      employeeId: existing.employeeId,
      timesheetId: id,
      action: "delete",
      originalValue: {
        workDate: existing.workDate,
        clockIn: existing.clockIn,
        clockOut: existing.clockOut,
        breakMinutes: existing.breakMinutes,
      },
      newValue: {},
      editReason,
    });
    await sql("delete from timesheet_corrections where timesheet_id = $1 and company_id = $2", [id, manager.companyId]);
    await sql(
      `delete from timesheets
       where id = $1 and employee_id in (select id from employees where company_id = $2)`,
      [id, manager.companyId],
    );
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
