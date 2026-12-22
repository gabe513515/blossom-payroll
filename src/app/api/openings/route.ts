import { requireHiring, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { getOpening, listOpenings } from "@/lib/people";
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

export async function GET(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    return viewerJson({ openings: await listOpenings(manager.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const departmentId = requiredId(body.departmentId, "Department");
    const departments = await listDepartments(manager.companyId);
    if (!departments.some((department) => department.id === departmentId)) {
      throw new HttpError(400, "Department was not found.");
    }
    const { payMin, payMax } = openingPay(body.payMin, body.payMax);
    const status = body.status == null ? "open" : openingStatus(body.status);
    const inserted = await sql<{ id: number }>(
      `insert into job_openings (company_id, title, department_id, pay_min, pay_max, status, summary)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id`,
      [
        manager.companyId,
        requiredString(body.title, "Title", 80),
        departmentId,
        payMin,
        payMax,
        status,
        optionalString(body.summary, "Summary", 2000),
      ],
    );
    const opening = await getOpening(manager.companyId, inserted[0].id);
    return viewerJson({ opening }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
