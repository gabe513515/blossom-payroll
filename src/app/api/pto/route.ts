import { requireApprover, requireCompany, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { asRecord, HttpError, jsonError, optionalString, requiredDate, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type PtoRow = {
  id: number;
  employee_id: number;
  employee_name: string;
  starts_on: string;
  ends_on: string;
  status: "pending" | "approved" | "declined";
  note: string;
};

async function listRequests(companyId: number, employeeId: number | null) {
  const rows = await sql<PtoRow>(
    `select p.id, p.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            p.starts_on::text as starts_on, p.ends_on::text as ends_on, p.status, p.note
     from pto_requests p
     join employees e on e.id = p.employee_id
     where p.company_id = $1 and ($2::int is null or p.employee_id = $2)
     order by p.starts_on desc, p.id desc`,
    [companyId, employeeId],
  );
  return rows.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    startsOn: row.starts_on.slice(0, 10),
    endsOn: row.ends_on.slice(0, 10),
    status: row.status,
    note: row.note,
  }));
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const employeeId = viewer.role === "employee" ? viewer.employeeId : null;
    if (viewer.role === "employee" && employeeId == null) return viewerJson({ requests: [] });
    return viewerJson({ requests: await listRequests(viewer.companyId, employeeId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) return viewerJson({ error: "Link your staff record before requesting PTO." }, 403);
    const body = asRecord(await request.json());
    const startsOn = requiredDate(body.startsOn, "Start date");
    const endsOn = requiredDate(body.endsOn, "End date");
    if (endsOn < startsOn) throw new HttpError(400, "The end date must be on or after the start date.");
    await sql(
      `insert into pto_requests (company_id, employee_id, starts_on, ends_on, status, note)
       values ($1, $2, $3, $4, 'pending', $5)`,
      [viewer.companyId, viewer.employeeId, startsOn, endsOn, optionalString(body.note, "Note", 400)],
    );
    return viewerJson({ requests: await listRequests(viewer.companyId, viewer.role === "employee" ? viewer.employeeId : null) }, 201);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const id = requiredId(body.id, "Request");
    const status = body.status;
    if (status !== "approved" && status !== "declined") throw new HttpError(400, "PTO status is invalid.");
    if (viewer.employeeId != null) {
      const own = await sql<{ id: number }>(
        "select id from pto_requests where id = $1 and company_id = $2 and employee_id = $3",
        [id, viewer.companyId, viewer.employeeId],
      );
      if (own[0]) throw new HttpError(403, "You cannot approve or decline your own time-off request.");
    }
    const updated = await sql<{ id: number }>(
      `update pto_requests
       set status = $1
       where id = $2 and company_id = $3 and status = 'pending'
       returning id`,
      [status, id, viewer.companyId],
    );
    if (!updated[0]) throw new HttpError(404, "That PTO request was not found.");
    return viewerJson({ requests: await listRequests(viewer.companyId, null) });
  } catch (error) {
    return jsonError(error);
  }
}
