import type { ProxySession, Viewer } from "./access";
import { writeAudit } from "./audit";
import { sql } from "./db";
import { clearCookieHeader, cookieHeader, readCookie, sealToken, unsealToken } from "./session";
import { HttpError } from "./validate";

export const PROXY_COOKIE = "blossom_proxy";
const PROXY_TTL_SECONDS = 60 * 60 * 8;

export type ProxyCookieState = {
  actorSub: string;
  actorEmployeeId: number | null;
  targetEmployeeId: number;
  companyId: number;
  grantId: number;
  exp: number;
};

type GrantRow = {
  id: number;
  actor_employee_id: number;
  target_employee_id: number;
  scope_note: string;
  active: boolean | number;
  target_first_name: string;
  target_last_name: string;
  target_role: string;
  target_app_role: string;
  target_status: string;
};

export function createProxyCookie(request: Request, state: Omit<ProxyCookieState, "exp">): string {
  const payload: ProxyCookieState = {
    ...state,
    exp: Math.floor(Date.now() / 1000) + PROXY_TTL_SECONDS,
  };
  return cookieHeader(request, PROXY_COOKIE, sealToken(payload), PROXY_TTL_SECONDS);
}

export function clearProxyCookie(request: Request): string {
  return clearCookieHeader(request, PROXY_COOKIE);
}

export function readProxyCookie(request: Request): ProxyCookieState | null {
  const state = unsealToken<ProxyCookieState>(readCookie(request, PROXY_COOKIE));
  if (!state || typeof state.actorSub !== "string" || !state.actorSub) return null;
  if (typeof state.exp !== "number" || state.exp * 1000 <= Date.now()) return null;
  if (!Number.isInteger(state.targetEmployeeId) || !Number.isInteger(state.companyId) || !Number.isInteger(state.grantId)) {
    return null;
  }
  return state;
}

async function activeGrant(companyId: number, actorEmployeeId: number, targetEmployeeId: number): Promise<GrantRow | null> {
  const rows = await sql<GrantRow>(
    `select g.id, g.actor_employee_id, g.target_employee_id, g.scope_note, g.active,
            e.first_name as target_first_name, e.last_name as target_last_name, e.role as target_role,
            e.app_role as target_app_role, e.status as target_status
     from proxy_grants g
     join employees e on e.id = g.target_employee_id
     where g.company_id = $1 and g.actor_employee_id = $2 and g.target_employee_id = $3
       and g.active = true and g.revoked_at is null
     limit 1`,
    [companyId, actorEmployeeId, targetEmployeeId],
  );
  return rows[0] ?? null;
}

export async function applyProxySession(request: Request, viewer: Viewer): Promise<Viewer> {
  const cookie = readProxyCookie(request);
  if (!cookie || cookie.actorSub !== viewer.sub || viewer.companyId !== cookie.companyId) {
    return { ...viewer, proxy: null };
  }
  if (viewer.employeeId == null || viewer.employeeId !== cookie.actorEmployeeId) {
    return { ...viewer, proxy: null };
  }
  const grant = await activeGrant(cookie.companyId, cookie.actorEmployeeId, cookie.targetEmployeeId);
  if (!grant || Number(grant.id) !== cookie.grantId) return { ...viewer, proxy: null };
  if (grant.target_status === "terminated" || grant.target_status === "inactive") {
    return { ...viewer, proxy: null };
  }
  const manager = grant.target_app_role === "manager";
  const proxy: ProxySession = {
    grantId: Number(grant.id),
    actorEmployeeId: viewer.employeeId,
    actorName: viewer.name,
    targetEmployeeId: Number(grant.target_employee_id),
    targetName: `${grant.target_first_name} ${grant.target_last_name}`.trim(),
    targetRole: grant.target_role,
    scopeNote: grant.scope_note,
  };
  return {
    ...viewer,
    role: manager ? "manager" : "employee",
    level: "staff",
    employeeId: Number(grant.target_employee_id),
    linked: true,
    proxy,
  };
}

export async function listProxyTargets(companyId: number, actorEmployeeId: number) {
  const rows = await sql<GrantRow>(
    `select g.id, g.actor_employee_id, g.target_employee_id, g.scope_note, g.active,
            e.first_name as target_first_name, e.last_name as target_last_name, e.role as target_role,
            e.app_role as target_app_role, e.status as target_status
     from proxy_grants g
     join employees e on e.id = g.target_employee_id
     where g.company_id = $1 and g.actor_employee_id = $2
       and g.active = true and g.revoked_at is null
       and e.status not in ('terminated', 'inactive')
     order by e.last_name, e.first_name`,
    [companyId, actorEmployeeId],
  );
  return rows.map((row) => ({
    grantId: Number(row.id),
    employeeId: Number(row.target_employee_id),
    name: `${row.target_first_name} ${row.target_last_name}`.trim(),
    role: row.target_role,
    appRole: row.target_app_role,
    scopeNote: row.scope_note,
  }));
}

export async function listProxyGrants(companyId: number) {
  const rows = await sql<{
    id: number;
    actor_employee_id: number;
    target_employee_id: number;
    scope_note: string;
    active: boolean | number;
    actor_first_name: string;
    actor_last_name: string;
    target_first_name: string;
    target_last_name: string;
    target_role: string;
    revoked_at: string | null;
  }>(
    `select g.id, g.actor_employee_id, g.target_employee_id, g.scope_note, g.active, g.revoked_at::text as revoked_at,
            a.first_name as actor_first_name, a.last_name as actor_last_name,
            t.first_name as target_first_name, t.last_name as target_last_name, t.role as target_role
     from proxy_grants g
     join employees a on a.id = g.actor_employee_id
     join employees t on t.id = g.target_employee_id
     where g.company_id = $1
     order by g.active desc, a.last_name, t.last_name`,
    [companyId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    actorEmployeeId: Number(row.actor_employee_id),
    actorName: `${row.actor_first_name} ${row.actor_last_name}`.trim(),
    targetEmployeeId: Number(row.target_employee_id),
    targetName: `${row.target_first_name} ${row.target_last_name}`.trim(),
    targetRole: row.target_role,
    scopeNote: row.scope_note,
    active: Boolean(row.active) && !row.revoked_at,
  }));
}

export async function saveProxyGrant(
  viewer: Viewer & { companyId: number },
  input: { actorEmployeeId: number; targetEmployeeId: number; scopeNote: string; active: boolean },
) {
  if (input.actorEmployeeId === input.targetEmployeeId) {
    throw new HttpError(400, "A person cannot be granted proxy access to their own account.");
  }
  const people = await sql<{ id: number }>(
    "select id from employees where company_id = $1 and id in ($2, $3)",
    [viewer.companyId, input.actorEmployeeId, input.targetEmployeeId],
  );
  if (people.length < 2) throw new HttpError(404, "Both people must belong to this company.");

  const existing = await sql<{ id: number }>(
    `select id from proxy_grants
     where company_id = $1 and actor_employee_id = $2 and target_employee_id = $3`,
    [viewer.companyId, input.actorEmployeeId, input.targetEmployeeId],
  );
  if (existing[0]) {
    await sql(
      `update proxy_grants
       set scope_note = $1, active = $2, revoked_at = $3, created_by_sub = $4, created_by_email = $5
       where id = $6 and company_id = $7`,
      [
        input.scopeNote,
        input.active,
        input.active ? null : new Date().toISOString(),
        viewer.sub,
        viewer.email,
        existing[0].id,
        viewer.companyId,
      ],
    );
    return Number(existing[0].id);
  }
  const inserted = await sql<{ id: number }>(
    `insert into proxy_grants (
       company_id, actor_employee_id, target_employee_id, scope_note, active, created_by_sub, created_by_email, revoked_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      viewer.companyId,
      input.actorEmployeeId,
      input.targetEmployeeId,
      input.scopeNote,
      input.active,
      viewer.sub,
      viewer.email,
      input.active ? null : new Date().toISOString(),
    ],
  );
  return Number(inserted[0]?.id);
}

export async function setProxyGrantActive(companyId: number, grantId: number, active: boolean) {
  const rows = await sql<{ id: number }>(
    "select id from proxy_grants where id = $1 and company_id = $2",
    [grantId, companyId],
  );
  if (!rows[0]) throw new HttpError(404, "Proxy grant was not found.");
  await sql(
    `update proxy_grants
     set active = $1, revoked_at = $2
     where id = $3 and company_id = $4`,
    [active, active ? null : new Date().toISOString(), grantId, companyId],
  );
}

export async function startProxySession(request: Request, viewer: Viewer & { companyId: number }, targetEmployeeId: number) {
  if (viewer.proxy) throw new HttpError(400, "Stop the current proxy session before becoming someone else.");
  if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record before using proxy access.");
  const grant = await activeGrant(viewer.companyId, viewer.employeeId, targetEmployeeId);
  if (!grant) throw new HttpError(403, "A company admin has not authorized you to become that user.");
  await writeAudit({
    companyId: viewer.companyId,
    actorSub: viewer.sub,
    actorEmail: viewer.email,
    action: "proxy_start",
    entityType: "proxy_grant",
    entityId: grant.id,
    newValues: {
      actorEmployeeId: viewer.employeeId,
      targetEmployeeId,
      targetName: `${grant.target_first_name} ${grant.target_last_name}`.trim(),
      scopeNote: grant.scope_note,
    },
  });
  return createProxyCookie(request, {
    actorSub: viewer.sub,
    actorEmployeeId: viewer.employeeId,
    targetEmployeeId,
    companyId: viewer.companyId,
    grantId: Number(grant.id),
  });
}

export async function stopProxySession(viewer: Viewer) {
  if (viewer.proxy) {
    await writeAudit({
      companyId: viewer.companyId,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
      action: "proxy_stop",
      entityType: "proxy_grant",
      entityId: viewer.proxy.grantId,
      newValues: {
        targetEmployeeId: viewer.proxy.targetEmployeeId,
        targetName: viewer.proxy.targetName,
      },
    });
  }
}
