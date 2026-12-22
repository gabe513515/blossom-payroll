import { requireCompany, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { encryptSecret, last4 } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { getEmployee } from "@/lib/queries";
import { asRecord, HttpError, jsonError, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const payroll = viewer.role === "admin" || viewer.role === "specialist";
    if (!payroll && viewer.employeeId !== employeeId) {
      throw new HttpError(403, "You can update only your own direct deposit.");
    }
    if (viewer.role === "manager") {
      throw new HttpError(403, "Managers cannot see or change bank details.");
    }
    const employee = await getEmployee(viewer.companyId, employeeId);
    if (!employee) throw new HttpError(404, "Employee was not found.");

    const routing = requiredString(body.bankRouting, "Routing number", 9);
    const account = requiredString(body.bankAccount, "Account number", 17);
    const accountType = body.bankAccountType === "savings" ? "savings" : "checking";
    if (!/^\d{9}$/.test(routing)) throw new HttpError(400, "Routing number must be 9 digits.");
    if (!/^\d{4,17}$/.test(account)) throw new HttpError(400, "Account number must be 4 to 17 digits.");

    await sql(
      `update employees
       set bank_routing = $1, bank_account = $2, bank_account_type = $3, bank_last4 = $4, updated_at = now()
       where id = $5 and company_id = $6`,
      [encryptSecret(routing), encryptSecret(account), accountType, last4(account), employeeId, viewer.companyId],
    );
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "update",
      entityType: "bank_details",
      entityId: employeeId,
      newValues: { last4: account.slice(-4) },
    });
    return viewerJson({ ok: true, bankAccountLast4: account.slice(-4) });
  } catch (error) {
    return jsonError(error);
  }
}
