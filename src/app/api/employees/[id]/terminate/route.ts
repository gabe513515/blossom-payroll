import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { getCompanyProfile, getEmployee } from "@/lib/queries";
import { revokeSessionsForEmail } from "@/lib/session";
import { requireStepUp } from "@/lib/step-up";
import { terminationEmail, finalPayDeadline } from "@/lib/termination";
import { sendMail } from "@/lib/mail";
import { asPayFrequency } from "@/lib/pay-schedule";
import {
  asRecord,
  HttpError,
  jsonError,
  optionalString,
  requiredDate,
  requiredId,
  terminationType,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const id = requiredId((await context.params).id, "Employee");
    const existing = await getEmployee(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Employee was not found.");
    if (existing.status === "terminated") {
      throw new HttpError(400, "This employee is already terminated.");
    }
    if (manager.employeeId != null && manager.employeeId === id) {
      throw new HttpError(400, "You cannot terminate your own employee record.");
    }

    const company = await getCompanyProfile(manager.companyId);
    const body = asRecord(await request.json());
    const terminatedAt =
      body.terminatedAt == null || body.terminatedAt === ""
        ? businessToday(company.timezone)
        : requiredDate(body.terminatedAt, "Termination date");
    const type = body.terminationType == null || body.terminationType === "" ? "other" : terminationType(body.terminationType);
    const reason = optionalString(body.terminationReason, "Termination notes", 500);
    const includeInFinalPay = body.includeInFinalPay !== false && body.includeInFinalPay !== "false";
    const sendNotice = body.sendTerminationEmail !== false && body.sendTerminationEmail !== "false";

    await sql(
      `update employees
       set status = 'terminated',
           terminated_at = $1,
           termination_type = $2,
           termination_reason = $3,
           include_in_final_pay = $4,
           updated_at = now()
       where id = $5 and company_id = $6`,
      [terminatedAt, type, reason, includeInFinalPay, id, manager.companyId],
    );

    // Cancel any future shifts after the termination date while preserving all historical shifts, timesheets, and pay stubs.
    const removedShifts = await sql<{ id: number }>(
      "delete from shifts where employee_id = $1 and shift_date > $2 returning id",
      [id, terminatedAt],
    );

    await revokeSessionsForEmail(existing.email);

    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "terminate",
      entityType: "employee",
      entityId: id,
      oldValues: { status: existing.status },
      newValues: {
        status: "terminated",
        terminatedAt,
        terminationType: type,
        terminationReason: reason,
        includeInFinalPay,
        removedFutureShifts: removedShifts.length,
      },
    });

    const finalPay = finalPayDeadline({
      state: existing.taxState || company.tax_state || "TX",
      separation: type,
      separationDate: terminatedAt,
      payFrequency: asPayFrequency(company.pay_schedule),
      paydayOffsetDays: Number(company.payday_offset_days ?? 5),
    });

    // Termination notice email is best-effort: a mail failure never undoes or blocks the termination.
    let emailSent = false;
    let emailDetail = sendNotice ? "" : "Termination notice email was turned off for this termination.";
    const recipient = (existing.email ?? "").trim();
    if (sendNotice && recipient) {
      try {
        const message = terminationEmail({
          companyName: manager.companyName,
          firstName: existing.firstName,
          lastName: existing.lastName,
          separationDate: terminatedAt,
          separation: type,
          reason,
          finalPay,
        });
        const result = await sendMail({ to: recipient, ...message });
        emailSent = result.status === "sent";
        emailDetail = result.status === "sent" ? "Termination notice emailed." : result.detail;
      } catch (error) {
        emailSent = false;
        emailDetail = error instanceof Error ? error.message : "Termination notice email failed.";
      }
    } else if (sendNotice) {
      emailDetail = "No email address is on file for this employee.";
    }

    return Response.json({
      employee: await getEmployee(manager.companyId, id),
      removedFutureShifts: removedShifts.length,
      finalPay,
      emailSent,
      emailDetail,
    });
  } catch (error) {
    return jsonError(error);
  }
}
