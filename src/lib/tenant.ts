import { sql } from "./db";
import { HttpError } from "./validate";

export async function assertEmployeeInCompany(companyId: number, employeeId: number): Promise<void> {
  const rows = await sql<{ id: number }>(
    "select id from employees where id = $1 and company_id = $2",
    [employeeId, companyId],
  );
  if (!rows[0]) throw new HttpError(404, "Employee was not found.");
}

export async function specialistAssignedToCompany(sub: string, email: string, companyId: number): Promise<boolean> {
  const rows = await sql<{ company_id: number }>(
    `select company_id from company_specialists
     where company_id = $1
       and (sub = $2 or sub in (select sub from firm_members where $3 <> '' and lower(email) = $3))
     limit 1`,
    [companyId, sub, email.trim().toLowerCase()],
  );
  return Boolean(rows[0]);
}

export async function listSpecialistCompanies(sub: string, email: string): Promise<Array<{ id: number; name: string }>> {
  return sql<{ id: number; name: string }>(
    `select distinct c.id, c.name
     from companies c
     join company_specialists s on s.company_id = c.id
     where c.deleted_at is null
       and (s.sub = $1 or s.sub in (select sub from firm_members where $2 <> '' and lower(email) = $2))
     order by c.name`,
    [sub, email.trim().toLowerCase()],
  );
}
