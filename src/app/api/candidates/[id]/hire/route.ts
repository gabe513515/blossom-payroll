import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { hideEmployeePay, requireHiring, runsPayroll } from "@/lib/access";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { startOnboarding } from "@/lib/people";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, getEmployee } from "@/lib/queries";
import { ensureRoleByName } from "@/lib/roles";
import { asRecord, HttpError, jsonError, requiredId, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Candidate");
    const body = asRecord(await request.json().catch(() => ({})));
    const rows = await sql<{
      id: number;
      opening_id: number;
      first_name: string;
      last_name: string;
      email: string;
      phone: string;
      stage: string;
      department_id: number;
      title: string;
      pay_min: string | number;
    }>(
      `select c.id, c.opening_id, c.first_name, c.last_name, c.email, c.phone, c.stage,
              o.department_id, o.title, o.pay_min
       from candidates c
       join job_openings o on o.id = c.opening_id
       where c.id = $1 and o.company_id = $2`,
      [id, manager.companyId],
    );
    const candidate = rows[0];
    if (!candidate) throw new HttpError(404, "Candidate was not found.");
    if (candidate.stage !== "offer") throw new HttpError(400, "Move the candidate to offer before hiring.");
    const payRate = body.payRate == null ? Number(candidate.pay_min) : requiredNumber(body.payRate, "Pay rate");
    if (payRate <= 0 || payRate > 500) throw new HttpError(400, "Pay rate must be between 0 and 500.");
    const assignedRole = await ensureRoleByName(
      manager.companyId,
      candidate.title,
      candidate.department_id,
      payRate,
    );
    const company = await getCompanyProfile(manager.companyId);
    const frequency = asPayFrequency(company.pay_schedule);

    const inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, role_id, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, phone, email, hire_date, status)
       values ($1, $2, $3, $4, $5, $6, $7, 0.18, 0, $8, $9, $10, $11, 'active')
       returning id`,
      [
        manager.companyId,
        candidate.first_name,
        candidate.last_name,
        assignedRole.name,
        assignedRole.id,
        candidate.department_id,
        payRate,
        frequency,
        candidate.phone,
        candidate.email,
        businessToday(),
      ],
    );
    const employeeId = inserted[0].id;
    await discardUnconfirmedPasswordAccounts(candidate.email);
    await startOnboarding(manager.companyId, employeeId);
    await sql("update candidates set stage = 'hired', employee_id = $1 where id = $2", [employeeId, id]);
    const employee = await getEmployee(manager.companyId, employeeId);
    return Response.json({
      employee: employee && !runsPayroll(manager.role) ? hideEmployeePay(employee) : employee,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "That email is already in the directory." }, { status: 409 });
    }
    return jsonError(error);
  }
}
