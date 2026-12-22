import { requireCompany, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "This sign-in is not linked to an employee record.");
    await sql(
      `update employees
       set gps_notice_acknowledged_at = coalesce(gps_notice_acknowledged_at, now()), updated_at = now()
       where id = $1 and company_id = $2`,
      [viewer.employeeId, viewer.companyId],
    );
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
