import { accessDenied, requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { employeeRecord } from "@/lib/people";
import { getCompanyProfile, withBankDetails } from "@/lib/queries";
import { finalPayDeadline } from "@/lib/termination";
import { asPayFrequency } from "@/lib/pay-schedule";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const id = requiredId((await context.params).id, "Employee");
    if (!runsPayroll(viewer.role) && viewer.employeeId !== id) {
      return accessDenied("You can open only your own pay record.");
    }
    const record = await employeeRecord(viewer.companyId, id, viewer.companyName);
    if (!record) throw new HttpError(404, "Employee was not found.");
    const bank = (
      await sql<{
        bank_routing: string;
        bank_account: string;
        bank_account_type: string;
        ach_authorized_at: string | null;
        ach_authorized_version: string | null;
      }>(
        "select bank_routing, bank_account, bank_account_type, ach_authorized_at::text as ach_authorized_at, ach_authorized_version from employees where id = $1 and company_id = $2",
        [id, viewer.companyId],
      )
    )[0];
    if (bank) {
      record.employee = withBankDetails(record.employee, bank);
      // Consent proof is only meaningful while bank details are on file, and only payroll staff need it.
      const showConsent = runsPayroll(viewer.role) && Boolean(record.employee.bankAccountLast4);
      record.employee.achAuthorizedAt = showConsent ? bank.ach_authorized_at : null;
      record.employee.achAuthorizedVersion = showConsent ? (bank.ach_authorized_version ?? "") : "";
    }
    let finalPay = null;
    if (runsPayroll(viewer.role) && record.employee.status === "terminated" && record.employee.terminatedAt) {
      const company = await getCompanyProfile(viewer.companyId);
      const kind = record.employee.terminationType;
      finalPay = finalPayDeadline({
        state: record.employee.taxState || company.tax_state || "TX",
        separation: kind === "voluntary" || kind === "involuntary" ? kind : "other",
        separationDate: record.employee.terminatedAt,
        payFrequency: asPayFrequency(company.pay_schedule),
        paydayOffsetDays: Number(company.payday_offset_days ?? 5),
      });
    }
    return viewerJson({ ...record, finalPay });
  } catch (error) {
    return jsonError(error);
  }
}
