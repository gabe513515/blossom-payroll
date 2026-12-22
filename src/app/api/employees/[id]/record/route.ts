import { accessDenied, requireCompany, runsPayroll, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { employeeRecord } from "@/lib/people";
import { withBankDetails } from "@/lib/queries";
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
      await sql<{ bank_routing: string; bank_account: string; bank_account_type: string }>(
        "select bank_routing, bank_account, bank_account_type from employees where id = $1 and company_id = $2",
        [id, viewer.companyId],
      )
    )[0];
    if (bank) record.employee = withBankDetails(record.employee, bank);
    return viewerJson(record);
  } catch (error) {
    return jsonError(error);
  }
}
