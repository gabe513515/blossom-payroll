import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { createOffer } from "@/lib/offers";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile } from "@/lib/queries";
import { ensureRoleByName } from "@/lib/roles";
import { asRecord, HttpError, jsonError, payFrequency, requiredId, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Candidate");
    const body = asRecord(await request.json().catch(() => ({})));
    const rows = await sql<{
      id: number;
      first_name: string;
      last_name: string;
      email: string;
      phone: string;
      stage: string;
      department_id: number;
      title: string;
      pay_min: string | number;
    }>(
      `select c.id, c.first_name, c.last_name, c.email, c.phone, c.stage,
              o.department_id, o.title, o.pay_min
       from candidates c
       join job_openings o on o.id = c.opening_id
       where c.id = $1 and o.company_id = $2`,
      [id, manager.companyId],
    );
    const candidate = rows[0];
    if (!candidate) throw new HttpError(404, "Candidate was not found.");
    if (candidate.stage === "declined" || candidate.stage === "hired") {
      throw new HttpError(400, "This candidate cannot receive a new offer letter from the current stage.");
    }
    const payRate = body.payRate == null ? Number(candidate.pay_min) : requiredNumber(body.payRate, "Pay rate");
    if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
    const assignedRole = await ensureRoleByName(manager.companyId, candidate.title, candidate.department_id, payRate);
    const company = await getCompanyProfile(manager.companyId);
    const frequency = body.payFrequency == null ? asPayFrequency(company.pay_schedule) : payFrequency(body.payFrequency);
    const result = await createOffer(manager.companyId, manager.companyName, manager.sub, {
      firstName: candidate.first_name,
      lastName: candidate.last_name,
      email: candidate.email,
      phone: candidate.phone,
      roleId: assignedRole.id,
      departmentId: candidate.department_id,
      payRate,
      payFrequency: frequency,
      startDate: typeof body.startDate === "string" && body.startDate ? body.startDate : businessToday(),
      customMessage: body.customMessage ?? "",
      candidateId: candidate.id,
    });
    return viewerJson({
      ...result,
      offer: runsPayroll(manager.role) ? result.offer : { ...result.offer, payRate: 0 },
    });
  } catch (error) {
    return jsonError(error);
  }
}
