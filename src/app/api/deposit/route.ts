import { requireCompany, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { startMicrodepositVerification } from "@/lib/bank-verification";
import { requireStepUp } from "@/lib/step-up";
import { writeSecurityEvent } from "@/lib/security-events";
import { decryptSecret, encryptSecret, last4 } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { getEmployee } from "@/lib/queries";
import { asRecord, HttpError, jsonError, requiredId, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    await requireStepUp(request);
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

    // A recorded onboarding authorization covers the account the employee entered. If the
    // routing, account, or type later changes through this route, that proof no longer
    // applies, so clear it and let the employer collect a fresh signed authorization.
    // Bank values are encrypted with a random IV, so compare the decrypted values.
    const previous = (
      await sql<{ bank_routing: string; bank_account: string; bank_account_type: string }>(
        "select bank_routing, bank_account, bank_account_type from employees where id = $1 and company_id = $2",
        [employeeId, viewer.companyId],
      )
    )[0];
    const unchanged =
      Boolean(previous) &&
      decryptSecret(previous.bank_routing) === routing &&
      decryptSecret(previous.bank_account) === account &&
      previous.bank_account_type === accountType;
    await sql(
      `update employees
       set bank_routing = $1, bank_account = $2, bank_account_type = $3, bank_last4 = $4,
           ach_authorized_at = case when $7 then ach_authorized_at else null end,
           ach_authorized_version = case when $7 then ach_authorized_version else null end,
           ach_authorized_ip = case when $7 then ach_authorized_ip else null end,
           bank_verification_status = case when $7 then bank_verification_status else 'unverified' end,
           updated_at = now()
       where id = $5 and company_id = $6`,
      [encryptSecret(routing), encryptSecret(account), accountType, last4(account), employeeId, viewer.companyId, unchanged],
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
    if (!unchanged) await startMicrodepositVerification(viewer.companyId, employeeId);
    await writeSecurityEvent({ kind: "bank_account_change", actorEmail: viewer.email, request, detail: { employeeId, last4: account.slice(-4) } });
    return viewerJson({ ok: true, bankAccountLast4: account.slice(-4), verification: unchanged ? "unchanged" : "pending_verification" });
  } catch (error) {
    return jsonError(error);
  }
}
