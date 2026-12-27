import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { assertBillingAllowsStaff } from "@/lib/billing-guard";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { getCompanyProfile, getEmployee } from "@/lib/queries";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Employee");
    const existing = await getEmployee(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Employee was not found.");
    if (existing.status === "active") {
      throw new HttpError(400, "This employee is already active.");
    }

    await assertBillingAllowsStaff(manager.companyId);
    const company = await getCompanyProfile(manager.companyId);
    const rehiredAt = businessToday(company.timezone);

    await sql(
      `update employees
       set status = 'active',
           rehired_at = $1,
           terminated_at = null,
           termination_type = '',
           termination_reason = '',
           include_in_final_pay = false,
           updated_at = now()
       where id = $2 and company_id = $3`,
      [rehiredAt, id, manager.companyId],
    );

    const { enqueueNewHireReport } = await import("@/lib/new-hire");
    await enqueueNewHireReport({
      companyId: manager.companyId,
      employeeId: id,
      hireDate: rehiredAt,
      state: existing.taxState || company.tax_state || "",
    }).catch(() => undefined);

    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "rehire",
      entityType: "employee",
      entityId: id,
      oldValues: { status: existing.status, terminatedAt: existing.terminatedAt ?? null },
      newValues: { status: "active", rehiredAt },
    });

    return Response.json({ employee: await getEmployee(manager.companyId, id) });
  } catch (error) {
    return jsonError(error);
  }
}
