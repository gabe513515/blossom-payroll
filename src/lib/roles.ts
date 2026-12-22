import { sql } from "./db";
import { industryById, type IndustryId } from "./industries";
import type { JobRole } from "./types";
import { HttpError } from "./validate";

type JobRoleRow = {
  id: number;
  name: string;
  department_id: number | null;
  department_name: string | null;
  default_pay_rate: string | number;
};

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

function mapRole(row: JobRoleRow): JobRole {
  return {
    id: row.id,
    name: row.name,
    departmentId: row.department_id,
    departmentName: row.department_name ?? "",
    defaultPayRate: num(row.default_pay_rate),
  };
}

const roleSelect = `
  select r.id, r.name, r.department_id, d.name as department_name, r.default_pay_rate
  from job_roles r
  left join departments d on d.id = r.department_id
`;

export async function listJobRoles(companyId: number): Promise<JobRole[]> {
  await ensureCompanyRoles(companyId);
  const rows = await sql<JobRoleRow>(`${roleSelect} where r.company_id = $1 order by r.name`, [companyId]);
  return rows.map(mapRole);
}

export async function getJobRole(companyId: number, id: number): Promise<JobRole | null> {
  const rows = await sql<JobRoleRow>(`${roleSelect} where r.company_id = $1 and r.id = $2`, [companyId, id]);
  return rows[0] ? mapRole(rows[0]) : null;
}

export async function getCompanyIndustry(companyId: number): Promise<IndustryId> {
  const rows = await sql<{ industry: string }>("select industry from companies where id = $1", [companyId]);
  return industryById(rows[0]?.industry).id;
}

export async function seedStarterRoles(companyId: number, industry: IndustryId): Promise<void> {
  const setup = industryById(industry);
  const departments = await sql<{ id: number; name: string }>(
    "select id, name from departments where company_id = $1 order by sort_order",
    [companyId],
  );
  const byName = new Map(departments.map((department) => [department.name, department.id]));
  const fallbackDepartmentId = departments[0]?.id ?? null;

  for (const role of setup.roles) {
    await sql(
      `insert into job_roles (company_id, name, department_id, default_pay_rate, starter_industry)
       values ($1, $2, $3, $4, $5)
       on conflict (company_id, name) do nothing`,
      [companyId, role.name, byName.get(role.department) ?? fallbackDepartmentId, role.defaultPayRate, industry],
    );
  }
}

export async function ensureCompanyRoles(companyId: number): Promise<void> {
  const existing = await sql<{ count: number | string }>(
    "select count(*) as count from job_roles where company_id = $1",
    [companyId],
  );
  if (Number(existing[0]?.count ?? 0) === 0) {
    await seedStarterRoles(companyId, await getCompanyIndustry(companyId));
  }

  await sql(
    `insert into job_roles (company_id, name, department_id, default_pay_rate)
     select e.company_id, e.role, min(e.department_id), round(avg(e.pay_rate), 2)
     from employees e
     where e.company_id = $1 and trim(e.role) <> ''
     group by e.company_id, e.role
     on conflict (company_id, name) do nothing`,
    [companyId],
  );

  await sql(
    `update employees
     set role_id = (
       select job_roles.id
       from job_roles
       where job_roles.company_id = employees.company_id
         and job_roles.name = employees.role
       limit 1
     )
     where company_id = $1 and role_id is null`,
    [companyId],
  );
}

export async function resolveAssignedRole(
  companyId: number,
  roleIdValue: unknown,
  roleNameValue: unknown,
): Promise<JobRole> {
  await ensureCompanyRoles(companyId);
  if (roleIdValue != null && roleIdValue !== "") {
    const roleId = Number(roleIdValue);
    if (!Number.isInteger(roleId) || roleId <= 0) throw new HttpError(400, "Role is invalid.");
    const role = await getJobRole(companyId, roleId);
    if (!role) throw new HttpError(400, "Role was not found.");
    return role;
  }
  if (typeof roleNameValue === "string" && roleNameValue.trim() !== "") {
    const name = roleNameValue.trim();
    const rows = await sql<JobRoleRow>(`${roleSelect} where r.company_id = $1 and r.name = $2`, [companyId, name]);
    if (rows[0]) return mapRole(rows[0]);
    throw new HttpError(400, "Choose a role from this company's role list.");
  }
  throw new HttpError(400, "Role is required.");
}

export async function ensureRoleByName(companyId: number, name: string, departmentId: number | null, payRate: number): Promise<JobRole> {
  await ensureCompanyRoles(companyId);
  const trimmed = name.trim();
  const existing = await sql<JobRoleRow>(`${roleSelect} where r.company_id = $1 and r.name = $2`, [companyId, trimmed]);
  if (existing[0]) return mapRole(existing[0]);
  const inserted = await sql<{ id: number }>(
    `insert into job_roles (company_id, name, department_id, default_pay_rate)
     values ($1, $2, $3, $4)
     returning id`,
    [companyId, trimmed, departmentId, payRate],
  );
  const created = await getJobRole(companyId, inserted[0].id);
  if (!created) throw new HttpError(500, "Could not save the role.");
  return created;
}
