import { sql } from "./db";
import { clearCookieHeader, cookieHeader, readCookie, sealToken, unsealToken } from "./session";

export const ADMIN_VIEW_COOKIE = "blossom_admin_view";
const ADMIN_VIEW_TTL_SECONDS = 60 * 60 * 24 * 7;

export type AdminViewMode = "admin" | "manager" | "employee" | "public";

export type AdminViewState = {
  mode: AdminViewMode;
  companyId: number | null;
  employeeId: number | null;
  sub: string;
  exp: number;
};

export function isAdminViewMode(value: unknown): value is AdminViewMode {
  return value === "admin" || value === "manager" || value === "employee" || value === "public";
}

export function adminViewRedirectPath(mode: AdminViewMode): string {
  if (mode === "admin") return "/admin";
  if (mode === "manager") return "/directory";
  if (mode === "employee") return "/my-pay";
  return "/";
}

export function createAdminViewCookie(
  request: Request,
  state: { mode: AdminViewMode; companyId: number | null; employeeId: number | null; sub: string },
): string {
  const payload: AdminViewState = {
    mode: state.mode,
    companyId: state.companyId,
    employeeId: state.employeeId,
    sub: state.sub,
    exp: Math.floor(Date.now() / 1000) + ADMIN_VIEW_TTL_SECONDS,
  };
  return cookieHeader(request, ADMIN_VIEW_COOKIE, sealToken(payload), ADMIN_VIEW_TTL_SECONDS);
}

export function clearAdminViewCookie(request: Request): string {
  return clearCookieHeader(request, ADMIN_VIEW_COOKIE);
}

export function readAdminViewCookie(request: Request): AdminViewState | null {
  const raw = readCookie(request, ADMIN_VIEW_COOKIE);
  const state = unsealToken<AdminViewState>(raw);
  if (!state || !isAdminViewMode(state.mode) || typeof state.sub !== "string" || !state.sub) {
    return null;
  }
  if (typeof state.exp !== "number" || state.exp * 1000 <= Date.now()) {
    return null;
  }
  const companyId =
    typeof state.companyId === "number" && Number.isInteger(state.companyId) && state.companyId > 0
      ? state.companyId
      : null;
  const employeeId =
    typeof state.employeeId === "number" && Number.isInteger(state.employeeId) && state.employeeId > 0
      ? state.employeeId
      : null;
  return {
    mode: state.mode,
    companyId,
    employeeId,
    sub: state.sub,
    exp: state.exp,
  };
}

export async function listAdminViewCompanies(): Promise<Array<{ id: number; name: string }>> {
  const rows = await sql<{ id: number; name: string }>(
    "select id, name from companies where deleted_at is null order by id asc",
  );
  return rows.map((row) => ({ id: Number(row.id), name: row.name }));
}

export async function listAdminViewEmployees(
  companyId: number,
): Promise<Array<{ id: number; name: string; role: string; status: string }>> {
  const rows = await sql<{ id: number; first_name: string; last_name: string; role: string; status: string | null }>(
    `select id, first_name, last_name, role, status
     from employees
     where company_id = $1
     order by case when coalesce(status, 'active') = 'active' then 0 else 1 end, id asc`,
    [companyId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    name: `${row.first_name} ${row.last_name}`.trim() || `Employee #${row.id}`,
    role: row.role || "Staff",
    status: row.status ?? "active",
  }));
}

export async function resolveAdminViewCompany(
  sub: string,
  email: string,
  preferredCompanyId: number | null,
  preferWithEmployees = false,
): Promise<{ id: number; name: string } | null> {
  if (preferredCompanyId != null) {
    const chosen = (
      await sql<{ id: number; name: string }>(
        "select id, name from companies where id = $1 and deleted_at is null limit 1",
        [preferredCompanyId],
      )
    )[0];
    if (chosen) return { id: Number(chosen.id), name: chosen.name };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const linked = (
    await sql<{ id: number; name: string }>(
      `select c.id, c.name
       from company_admins a
       join companies c on c.id = a.company_id
       where c.deleted_at is null
         and (a.sub = $1 or ($2 <> '' and lower(a.email) = $2))
       order by case when a.sub = $1 then 0 else 1 end, c.id asc
       limit 1`,
      [sub, normalizedEmail],
    )
  )[0];
  if (linked) {
    if (!preferWithEmployees) return { id: Number(linked.id), name: linked.name };
    const hasEmp = (
      await sql<{ id: number }>("select id from employees where company_id = $1 limit 1", [linked.id])
    )[0];
    if (hasEmp) return { id: Number(linked.id), name: linked.name };
  }

  if (preferWithEmployees) {
    const withEmployee = (
      await sql<{ id: number; name: string }>(
        `select c.id, c.name
         from companies c
         where c.deleted_at is null
           and exists (select 1 from employees e where e.company_id = c.id)
         order by c.id asc
         limit 1`,
      )
    )[0];
    if (withEmployee) return { id: Number(withEmployee.id), name: withEmployee.name };
  }

  if (linked) return { id: Number(linked.id), name: linked.name };

  const fallback = (
    await sql<{ id: number; name: string }>(
      "select id, name from companies where deleted_at is null order by id asc limit 1",
    )
  )[0];
  return fallback ? { id: Number(fallback.id), name: fallback.name } : null;
}

export async function resolveAdminViewEmployee(
  companyId: number,
  email: string,
  preferredEmployeeId: number | null,
): Promise<{ id: number; firstName: string; lastName: string; role: string; status: string } | null> {
  if (preferredEmployeeId != null) {
    const chosen = (
      await sql<{ id: number; first_name: string; last_name: string; role: string; status: string | null }>(
        "select id, first_name, last_name, role, status from employees where id = $1 and company_id = $2 limit 1",
        [preferredEmployeeId, companyId],
      )
    )[0];
    if (chosen) {
      return {
        id: Number(chosen.id),
        firstName: chosen.first_name,
        lastName: chosen.last_name,
        role: chosen.role,
        status: chosen.status ?? "active",
      };
    }
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail) {
    const own = (
      await sql<{ id: number; first_name: string; last_name: string; role: string; status: string | null }>(
        `select id, first_name, last_name, role, status
         from employees
         where company_id = $1 and lower(email) = $2
         order by case when coalesce(status, 'active') = 'active' then 0 else 1 end, id desc
         limit 1`,
        [companyId, normalizedEmail],
      )
    )[0];
    if (own) {
      return {
        id: Number(own.id),
        firstName: own.first_name,
        lastName: own.last_name,
        role: own.role,
        status: own.status ?? "active",
      };
    }
  }

  const fallback = (
    await sql<{ id: number; first_name: string; last_name: string; role: string; status: string | null }>(
      `select id, first_name, last_name, role, status
       from employees
       where company_id = $1
       order by case when coalesce(status, 'active') = 'active' then 0 else 1 end, id asc
       limit 1`,
      [companyId],
    )
  )[0];
  if (!fallback) return null;
  return {
    id: Number(fallback.id),
    firstName: fallback.first_name,
    lastName: fallback.last_name,
    role: fallback.role,
    status: fallback.status ?? "active",
  };
}
