import { requireHiring, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { getOpening } from "@/lib/people";
import { listDepartments } from "@/lib/queries";
import {
  asRecord,
  HttpError,
  jsonError,
  openingPay,
  openingStatus,
  optionalString,
  requiredId,
  requiredString,
} from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Opening");
    const existing = await getOpening(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Opening was not found.");
    const body = asRecord(await request.json());
    const title = body.title == null ? existing.title : requiredString(body.title, "Title", 80);
    const departmentId = body.departmentId == null ? existing.departmentId : requiredId(body.departmentId, "Department");
    const departments = await listDepartments(manager.companyId);
    if (!departments.some((department) => department.id === departmentId)) {
      throw new HttpError(400, "Department was not found.");
    }
    const { payMin, payMax } = openingPay(
      body.payMin == null ? existing.payMin : body.payMin,
      body.payMax == null ? existing.payMax : body.payMax,
    );
    const status = body.status == null ? existing.status : openingStatus(body.status);
    const summary = body.summary == null ? existing.summary : optionalString(body.summary, "Summary", 2000);
    const updated = await sql<{ id: number }>(
      `update job_openings
       set title = $1, department_id = $2, pay_min = $3, pay_max = $4, status = $5, summary = $6
       where id = $7 and company_id = $8
       returning id`,
      [title, departmentId, payMin, payMax, status, summary, id, manager.companyId],
    );
    if (!updated[0]) throw new HttpError(404, "Opening was not found.");
    return viewerJson({ opening: await getOpening(manager.companyId, id) });
  } catch (error) {
    return jsonError(error);
  }
}
