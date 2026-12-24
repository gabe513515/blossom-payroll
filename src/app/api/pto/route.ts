import { requireApprover, requireCompany, requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { deductPtoOnApproval, getPtoPolicy, listPtoBalances, ptoHoursForRange, savePtoPolicy } from "@/lib/pto";
import { getCompanyProfile } from "@/lib/queries";
import { notifyEmployeePtoDecision } from "@/lib/staff-notifications";
import { asRecord, HttpError, jsonError, optionalString, requiredDate, requiredId, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

type PtoRow = {
  id: number;
  employee_id: number;
  employee_name: string;
  starts_on: string;
  ends_on: string;
  status: "pending" | "approved" | "declined";
  note: string;
  hours: string | number;
};

async function listRequests(companyId: number, employeeId: number | null) {
  const rows = await sql<PtoRow>(
    `select p.id, p.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            p.starts_on::text as starts_on, p.ends_on::text as ends_on, p.status, p.note, p.hours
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
    hours: Number(row.hours ?? 0),
  }));
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const employeeId = viewer.role === "employee" ? viewer.employeeId : null;
    if (viewer.role === "employee" && employeeId == null) {
      return viewerJson({ requests: [], balances: [], policy: await getPtoPolicy(viewer.companyId) });
    }
    return viewerJson({
      requests: await listRequests(viewer.companyId, employeeId),
      balances: await listPtoBalances(viewer.companyId, employeeId),
      policy: await getPtoPolicy(viewer.companyId),
    });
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
    const policy = await getPtoPolicy(viewer.companyId);
    const hours = ptoHoursForRange(startsOn, endsOn, policy.hoursPerDay);
    await sql(
      `insert into pto_requests (company_id, employee_id, starts_on, ends_on, status, note, hours)
       values ($1, $2, $3, $4, 'pending', $5, $6)`,
      [viewer.companyId, viewer.employeeId, startsOn, endsOn, optionalString(body.note, "Note", 400), hours],
    );
    return viewerJson(
      {
        requests: await listRequests(viewer.companyId, viewer.role === "employee" ? viewer.employeeId : null),
        balances: await listPtoBalances(viewer.companyId, viewer.role === "employee" ? viewer.employeeId : null),
        policy,
      },
      201,
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = asRecord(await request.json());
    if (body.annualHours != null || body.hoursPerDay != null) {
      const owner = await requireManager(request);
      if (owner instanceof Response) return owner;
      const current = await getPtoPolicy(owner.companyId);
      const policy = await savePtoPolicy(owner.companyId, {
        annualHours: body.annualHours == null ? current.annualHours : requiredNumber(body.annualHours, "Annual PTO hours"),
        hoursPerDay: body.hoursPerDay == null ? current.hoursPerDay : requiredNumber(body.hoursPerDay, "Hours per day"),
      });
      return viewerJson({
        requests: await listRequests(owner.companyId, null),
        balances: await listPtoBalances(owner.companyId, null),
        policy,
      });
    }
    const viewer = await requireApprover(request);
    if (viewer instanceof Response) return viewer;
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
    const pending = await sql<{ id: number }>(
      "select id from pto_requests where id = $1 and company_id = $2 and status = 'pending'",
      [id, viewer.companyId],
    );
    if (!pending[0]) throw new HttpError(404, "That PTO request was not found.");
    if (status === "approved") await deductPtoOnApproval(viewer.companyId, id);
    const updated = await sql<{ id: number }>(
      `update pto_requests
       set status = $1
       where id = $2 and company_id = $3 and status = 'pending'
       returning id`,
      [status, id, viewer.companyId],
    );
    if (!updated[0]) throw new HttpError(404, "That PTO request was not found.");
    const detail = (
      await sql<{
        email: string;
        first_name: string;
        last_name: string;
        starts_on: string;
        ends_on: string;
        hours: string | number;
      }>(
        `select e.email, e.first_name, e.last_name, p.starts_on::text as starts_on, p.ends_on::text as ends_on, p.hours
         from pto_requests p
         join employees e on e.id = p.employee_id
         where p.id = $1 and p.company_id = $2`,
        [id, viewer.companyId],
      )
    )[0];
    if (detail?.email) {
      const company = await getCompanyProfile(viewer.companyId).catch(() => null);
      void notifyEmployeePtoDecision({
        to: detail.email,
        employeeName: `${detail.first_name} ${detail.last_name}`.trim(),
        companyName: company?.name || "your employer",
        status,
        startsOn: String(detail.starts_on).slice(0, 10),
        endsOn: String(detail.ends_on).slice(0, 10),
        hours: Number(detail.hours ?? 0),
      });
    }
    return viewerJson({
      requests: await listRequests(viewer.companyId, null),
      balances: await listPtoBalances(viewer.companyId, null),
      policy: await getPtoPolicy(viewer.companyId),
    });
  } catch (error) {
    return jsonError(error);
  }
}
