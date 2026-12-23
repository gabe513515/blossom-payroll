import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { getCompanyProfile, getEmployee } from "@/lib/queries";
import { revokeSessionsForEmail } from "@/lib/session";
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

    return Response.json({
      employee: await getEmployee(manager.companyId, id),
      removedFutureShifts: removedShifts.length,
    });
  } catch (error) {
    return jsonError(error);
  }
}
