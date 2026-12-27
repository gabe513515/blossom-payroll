import { accessDenied, requireViewer, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { specialistAssignedToCompany } from "@/lib/tenant";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before opening payroll.");
    if (!viewer.firm) return accessDenied("Payroll specialists only.");
    const body = asRecord(await request.json());
    const companyId = requiredId(body.companyId, "Company");
    const company = await sql<{ id: number }>("select id from companies where id = $1 and deleted_at is null", [companyId]);
    if (!company[0]) throw new HttpError(404, "That company was not found.");
    if (!(await specialistAssignedToCompany(viewer.sub, viewer.email, companyId))) {
      throw new HttpError(403, "This specialist is not assigned to that company.");
    }
    await sql(
      `insert into firm_active_company (sub, company_id) values ($1, $2)
       on conflict (sub) do update set company_id = excluded.company_id`,
      [viewer.sub, companyId],
    );
    return viewerJson({ ok: true, companyId });
  } catch (error) {
    return jsonError(error);
  }
}
