import { readAdminCompany } from "@/lib/admin-data";
import { requireSuperAdmin } from "@/lib/super-admin";
import { HttpError, jsonError } from "@/lib/validate";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireSuperAdmin(request);
    if (admin instanceof Response) return admin;
    const companyId = Number((await context.params).id);
    if (!Number.isInteger(companyId) || companyId <= 0) throw new HttpError(400, "Company is invalid.");
    const company = await readAdminCompany(companyId);
    if (!company) throw new HttpError(404, "Company was not found.");
    const employees = await sql("select id, first_name, last_name, email, role, status from employees where company_id = $1", [companyId]);
    const runs = await sql("select id, period_start, period_end, status, gross_total, net_total from pay_runs where company_id = $1", [companyId]);
    return new Response(JSON.stringify({ company, employees, runs }, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="company-${companyId}-export.json"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
