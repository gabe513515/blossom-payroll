import { getIdentity } from "../../cursor/identity";
import { passwordAccountForSub } from "./accounts";
import { sql } from "./db";
import { readAdminViewCookie, resolveAdminViewCompany, resolveAdminViewEmployee } from "./admin-view";
import { guardMutation } from "./csrf";
import { mfaEnrollmentRequired } from "./mfa-policy";
import { clientKey, rateLimit } from "./rate-limit";
import { readSession } from "./session";
import { isSuperAdminEmail } from "./super-admin-emails";
import type { Employee } from "./types";
import { HttpError } from "./validate";

export type AccessLevel = "manager" | "staff";
export type AppRole = "admin" | "specialist" | "manager" | "employee";

export type ProxySession = {
  grantId: number;
  actorEmployeeId: number | null;
  actorName: string;
  targetEmployeeId: number;
  targetName: string;
  targetRole: string;
  scopeNote: string;
};

export type Viewer = {
  sub: string;
  role: AppRole;
  level: AccessLevel;
  firm: boolean;
  employeeId: number | null;
  companyId: number | null;
  companyName: string;
  name: string;
  email: string;
  linked: boolean;
  emailVerified: boolean;
  proxy?: ProxySession | null;
};

type SignedIn = {
  sub: string;
  email: string;
  emailVerified: boolean;
  companyConfirmed: boolean;
  name: string;
  teamAdmin: boolean;
};

function recordEmail(identity: SignedIn): string {
  // A verified email proves the person owns that inbox, so it is safe to match it to the
  // employee, admin, or invite record the employer created. Some older accounts have
  // email_verified = true with company_confirmed = false (for example someone who signed up
  // and confirmed before their employer added them). Requiring company_confirmed here left
  // those onboarded employees with no company, and the app then asked them to create one.
  if (!identity.emailVerified && !identity.companyConfirmed) return "";
  return identity.email.trim().toLowerCase();
}

/**
 * Picks the employee record a signed-in person belongs to when the same email is on more
 * than one company: an active record wins, then the newest record.
 */
function pickEmployeeMatch<T extends { id: number; status?: string | null }>(matches: T[]): T | null {
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];
  const active = matches.filter((row) => (row.status ?? "active") !== "inactive" && row.status !== "terminated");
  const pool = active.length > 0 ? active : matches;
  return [...pool].sort((a, b) => b.id - a.id)[0];
}

/** True when this email is on an employee record, so the person should join that company, not open a new one. */
export async function emailBelongsToEmployee(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const rows = await sql<{ id: number }>(
    `select e.id from employees e
     join companies c on c.id = e.company_id
     where lower(e.email) = $1 and c.deleted_at is null
     limit 1`,
    [normalized],
  );
  return Boolean(rows[0]);
}

export type CompanyViewer = Viewer & { companyId: number };

const privateHeaders = { "cache-control": "private, no-store" };

export function accessDenied(message: string, status = 403): Response {
  return Response.json({ error: message }, { status, headers: privateHeaders });
}

export function runsPayroll(role: AppRole): boolean {
  return role === "admin" || role === "specialist";
}

export function seesTeam(role: AppRole): boolean {
  return role !== "employee";
}

export function canManageHiring(role: AppRole): boolean {
  return role === "admin" || role === "specialist" || role === "manager";
}

export function canUseOpsTemplates(role: AppRole): boolean {
  return role === "admin" || role === "specialist" || role === "manager";
}

export async function requireOpsTemplates(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  if (!canUseOpsTemplates(viewer.role)) {
    return accessDenied("Operations templates are for company admins and managers.");
  }
  return viewer;
}

async function isFirmMember(identity: SignedIn): Promise<boolean> {
  if (identity.teamAdmin && identityBypassAllowed()) {
    await sql(
      `insert into firm_members (sub, email) values ($1, $2)
       on conflict (sub) do update set email = excluded.email`,
      [identity.sub, identity.email.trim().toLowerCase()],
    );
    return true;
  }
  const email = recordEmail(identity);
  const rows = await sql<{ sub: string }>(
    `select sub from firm_members
     where sub = $1 or ($2 <> '' and lower(email) = $2)
     limit 1`,
    [identity.sub, email],
  );
  return Boolean(rows[0]);
}

export type GrantedDirectoryRole = "employee" | "manager" | "admin";

export function grantedDirectoryRole(value: unknown, viewerRole: AppRole): GrantedDirectoryRole {
  if (value === "admin") {
    if (viewerRole !== "admin") {
      throw new HttpError(403, "Only the company admin can grant company admin access.");
    }
    return "admin";
  }
  if (value === "manager") return "manager";
  return "employee";
}

export async function recordDirectoryGrant(
  companyId: number,
  email: string,
  role: GrantedDirectoryRole,
  invitedBy: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  await sql(
    `insert into company_invites (company_id, email, role, invited_by)
     values ($1, $2, $3, $4)
     on conflict (company_id, email) do update set role = excluded.role, invited_by = excluded.invited_by, accepted_at = null`,
    [companyId, normalized, role, invitedBy],
  );
}

export async function bindCompanyLogin(email: string, sub: string): Promise<void> {
  const companyEmail = email.trim().toLowerCase();
  if (!companyEmail || !sub) return;
  await acceptInvite(companyEmail, sub);
}

async function acceptInvite(companyEmail: string, sub: string) {
  const invite = (
    await sql<{ id: number; company_id: number; role: string }>(
      `select id, company_id, role
       from company_invites
       where lower(email) = $1 and accepted_at is null
       order by id
       limit 1`,
      [companyEmail],
    )
  )[0];
  if (!invite) return;

  if (invite.role === "admin") {
    const existing = await sql<{ company_id: number }>("select company_id from company_admins where sub = $1", [sub]);
    if (existing[0] && existing[0].company_id !== invite.company_id) return;
    await sql(
      `insert into company_admins (company_id, sub, email)
       values ($1, $2, $3)
       on conflict (sub) do nothing`,
      [invite.company_id, sub, companyEmail],
    );
    const granted = await sql<{ company_id: number }>(
      "select company_id from company_admins where sub = $1 and company_id = $2",
      [sub, invite.company_id],
    );
    if (!granted[0]) return;
  } else {
    const appRole = invite.role === "manager" ? "manager" : "employee";
    const level = appRole === "manager" ? "manager" : "staff";
    const updated = await sql<{ id: number }>(
      `update employees
       set app_role = $1, access_level = $2, updated_at = now()
       where company_id = $3 and lower(email) = $4
       returning id`,
      [appRole, level, invite.company_id, companyEmail],
    );
    if (!updated[0]) return;
  }

  await sql("update company_invites set accepted_at = now() where id = $1", [invite.id]);
}

async function firmCompany(identity: SignedIn): Promise<{ company_id: number; company_name: string } | undefined> {
  const email = recordEmail(identity);
  const active = (
    await sql<{ company_id: number; company_name: string }>(
      `select c.id as company_id, c.name as company_name
       from firm_active_company a
       join companies c on c.id = a.company_id
       join company_specialists s on s.company_id = c.id
       where c.deleted_at is null
         and (a.sub = $1
          or a.sub in (select sub from firm_members where $2 <> '' and lower(email) = $2))
         and (s.sub = $1
          or s.sub in (select sub from firm_members where $2 <> '' and lower(email) = $2))
       order by case when a.sub = $1 then 0 else 1 end
       limit 1`,
      [identity.sub, email],
    )
  )[0];
  if (active) return active;
  return undefined;
}

function identityBypassAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

async function signedInPerson(request: Request): Promise<SignedIn | Response> {
  const identity = identityBypassAllowed() ? await getIdentity(request) : null;
  // getIdentity falls back to the simulated dev viewer whenever CURSOR_APP_ID and
  // VERCEL are unset, which is also true on Render. Never trust that simulated
  // viewer in a production build: otherwise every anonymous visitor (and every
  // crawler) is treated as a signed-in payroll specialist and boots the database.
  const simulatedInProduction =
    Boolean(identity?.verified && identity.simulated && process.env.NODE_ENV === "production");
  if (identity?.verified && !identity.simulated && !simulatedInProduction) {
    if (identity.kind !== "person") return accessDenied("This app is for signed-in people.");
    return {
      sub: identity.sub,
      email: identity.email,
      emailVerified: identity.emailVerified,
      companyConfirmed: identity.emailVerified,
      name: identity.name,
      teamAdmin: identity.appVisibility === "team" && identity.teamRole === "admin",
    };
  }
  const session = await readSession(request);
  if (!session) {
    if (identity?.verified && identity.simulated && !simulatedInProduction) {
      if (identity.kind !== "person") return accessDenied("This app is for signed-in people.");
      return {
        sub: identity.sub,
        email: identity.email,
        emailVerified: identity.emailVerified,
        companyConfirmed: identity.emailVerified,
        name: identity.name,
        teamAdmin: identity.appVisibility === "team" && identity.teamRole === "admin",
      };
    }
    return Response.json({ error: "unauthorized" }, { status: 401, headers: privateHeaders });
  }
  if (session.sub.startsWith("password:")) {
    const account = await passwordAccountForSub(session.sub);
    if (!account || account.email !== session.email.trim().toLowerCase()) {
      return Response.json({ error: "unauthorized" }, { status: 401, headers: privateHeaders });
    }
    // Always trust the live password_accounts row. Session cookies can stay
    // emailVerified:false after the user confirms in another browser or in-app mail view.
    return {
      sub: session.sub,
      email: account.email,
      emailVerified: account.emailVerified || account.companyConfirmed,
      companyConfirmed: account.companyConfirmed,
      name: account.name,
      teamAdmin: false,
    };
  }
  return {
    sub: session.sub,
    email: session.email,
    emailVerified: session.emailVerified,
    companyConfirmed: session.emailVerified,
    name: session.name,
    teamAdmin: false,
  };
}

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  try {
    guardMutation(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      if (!(await rateLimit(clientKey(request, "api-auth"), 300, 60 * 1000))) {
        return Response.json({ error: "Too many requests. Try again in a minute." }, { status: 429, headers: privateHeaders });
      }
    }
  } catch (error) {
    if (error instanceof HttpError) return accessDenied(error.message, error.status);
    throw error;
  }
  const viewer = await resolveSignedInViewer(request);
  if (viewer instanceof Response) return viewer;
  const { applyProxySession } = await import("./proxy-session");
  return applyProxySession(request, viewer);
}

async function resolveSignedInViewer(request: Request): Promise<Viewer | Response> {
  const identity = await signedInPerson(request);
  if (identity instanceof Response) return identity;

  const email = identity.email.trim().toLowerCase();
  const matchedEmail = recordEmail(identity);
  if (matchedEmail) await acceptInvite(matchedEmail, identity.sub);

  if (isSuperAdminEmail(identity.email, identity.emailVerified)) {
    const view = readAdminViewCookie(request);
    if (view && view.sub === identity.sub) {
      if (view.mode === "manager") {
        const company = await resolveAdminViewCompany(identity.sub, email, view.companyId, false);
        const linked = company && matchedEmail
          ? (
              await sql<{ id: number }>(
                "select id from employees where company_id = $1 and lower(email) = $2 order by id desc limit 1",
                [company.id, matchedEmail],
              )
            )[0]
          : undefined;
        return {
          sub: identity.sub,
          role: "admin",
          level: "manager",
          firm: false,
          employeeId: linked ? Number(linked.id) : null,
          companyId: company?.id ?? null,
          companyName: company?.name ?? "",
          name: identity.name || email || "Admin",
          email,
          linked: Boolean(linked),
          emailVerified: true,
        };
      }
      if (view.mode === "employee") {
        const company = await resolveAdminViewCompany(identity.sub, email, view.companyId, true);
        const emp = company ? await resolveAdminViewEmployee(company.id, email, view.employeeId) : null;
        return {
          sub: identity.sub,
          role: "employee",
          level: "staff",
          firm: false,
          employeeId: emp?.id ?? null,
          companyId: company?.id ?? null,
          companyName: company?.name ?? "",
          name: emp ? `${emp.firstName} ${emp.lastName}`.trim() : identity.name || email || "Employee",
          email,
          linked: Boolean(emp),
          emailVerified: true,
        };
      }
    }
  }

  const firm = await isFirmMember(identity);
  if (firm) {
    const company = await firmCompany(identity);
    if (company) {
      await sql(
        `insert into company_specialists (company_id, sub) values ($1, $2)
         on conflict do nothing`,
        [company.company_id, identity.sub],
      );
    }
    return {
      sub: identity.sub,
      role: "specialist",
      level: "manager",
      firm: true,
      employeeId: null,
      companyId: company?.company_id ?? null,
      companyName: company?.company_name ?? "",
      name: identity.name || email || "Payroll specialist",
      email,
      linked: false,
      emailVerified: identity.emailVerified,
    };
  }

  const admin = (
    await sql<{ company_id: number; company_name: string }>(
      `select a.company_id, c.name as company_name
       from company_admins a
       join companies c on c.id = a.company_id
       where c.deleted_at is null
         and (a.sub = $1 or ($2 <> '' and lower(a.email) = $2))
       order by case when a.sub = $1 then 0 else 1 end
       limit 1`,
      [identity.sub, matchedEmail],
    )
  )[0];

  const matches = matchedEmail
    ? await sql<{ id: number; company_id: number; company_name: string; app_role: string; status: string | null }>(
        `select e.id, e.company_id, c.name as company_name, e.app_role, e.status
         from employees e
         join companies c on c.id = e.company_id
         where lower(e.email) = $1 and c.deleted_at is null`,
        [matchedEmail],
      )
    : [];

  if (admin) {
    const linked = matches.find((row) => row.company_id === admin.company_id);
    return {
      sub: identity.sub,
      role: "admin",
      level: "manager",
      firm: false,
      employeeId: linked?.id ?? null,
      companyId: admin.company_id,
      companyName: admin.company_name,
      name: identity.name || email || "Admin",
      email,
      linked: Boolean(linked),
      emailVerified: identity.emailVerified,
    };
  }

  const employeeMatch = pickEmployeeMatch(matches);
  if (employeeMatch) {
    const manager = employeeMatch.app_role === "manager";
    return {
      sub: identity.sub,
      role: manager ? "manager" : "employee",
      level: "staff",
      firm: false,
      employeeId: employeeMatch.id,
      companyId: employeeMatch.company_id,
      companyName: employeeMatch.company_name,
      name: identity.name || email || "Staff",
      email,
      linked: true,
      emailVerified: true,
    };
  }

  return {
    sub: identity.sub,
    role: "employee",
    level: "staff",
    firm: false,
    employeeId: null,
    companyId: null,
    companyName: "",
    name: identity.name || email || "Staff",
    email,
    linked: false,
    emailVerified: identity.emailVerified,
  };
}

export function publicViewer(viewer: Viewer): Omit<Viewer, "sub"> {
  return {
    role: viewer.role,
    level: viewer.level,
    firm: viewer.firm,
    employeeId: viewer.employeeId,
    companyId: viewer.companyId,
    companyName: viewer.companyName,
    name: viewer.name,
    email: viewer.email,
    linked: viewer.linked,
    emailVerified: viewer.emailVerified,
    proxy: viewer.proxy ?? null,
  };
}

export async function requireCompanyAllowUnpaid(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!viewer.emailVerified) {
    return accessDenied("Confirm this email before opening payroll.");
  }
  if (viewer.companyId == null) {
    return accessDenied(viewer.firm ? "Add a client company to open payroll." : "Create your company to open payroll.");
  }
  const separated = await separatedEmployeeLock(request, viewer);
  if (separated) return separated;
  return viewer as CompanyViewer;
}

/**
 * Former employees (terminated or inactive) keep read-only access to their own pay records
 * (GET/HEAD), but cannot change anything in the portal or use staff tools after separation.
 */
async function separatedEmployeeLock(request: Request, viewer: Viewer): Promise<Response | null> {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (viewer.firm || viewer.employeeId == null) return null;
  if (viewer.role !== "employee" && viewer.role !== "manager") return null;
  const rows = await sql<{ status: string | null }>("select status from employees where id = $1", [viewer.employeeId]);
  const status = rows[0]?.status ?? "active";
  if (status === "terminated" || status === "inactive") {
    return accessDenied(
      "Your employment with this company has ended, so portal changes are turned off. Your pay records stay available to view. Contact your former employer for copies of final pay or tax forms.",
    );
  }
  return null;
}

export async function requireCompany(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompanyAllowUnpaid(request);
  if (viewer instanceof Response) return viewer;
  if (isSuperAdminEmail(viewer.email, viewer.emailVerified)) return viewer;
  const { billingRequiredMessage, companyHasPaidAccess } = await import("./billing");
  if (!(await companyHasPaidAccess(viewer.companyId))) {
    return Response.json(
      { error: billingRequiredMessage(), code: "payment_required" },
      { status: 402, headers: privateHeaders },
    );
  }
  if ((viewer.role === "admin" || viewer.role === "specialist") && (await mfaEnrollmentRequired(viewer))) {
    return Response.json(
      { error: "Turn on authenticator or email two-factor authentication before using payroll admin tools.", code: "mfa_required" },
      { status: 403, headers: privateHeaders },
    );
  }
  const session = await readSession(request);
  if (session?.sid) {
    await sql("update auth_sessions set idle_timeout_minutes = 30 where id = $1 and idle_timeout_minutes < 30", [session.sid]).catch(() => undefined);
  }
  return viewer;
}

export async function requireManager(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  if (!runsPayroll(viewer.role)) {
    return accessDenied("Company admins and payroll specialists only.");
  }
  if (await mfaEnrollmentRequired(viewer)) {
    return Response.json(
      { error: "Turn on authenticator or email two-factor authentication before using payroll admin tools.", code: "mfa_required" },
      { status: 403, headers: privateHeaders },
    );
  }
  if (viewer.role === "admin" || viewer.role === "specialist") {
    const session = await readSession(request);
    if (session?.sid) {
      await sql("update auth_sessions set idle_timeout_minutes = 30 where id = $1", [session.sid]).catch(() => undefined);
    }
  }
  return viewer;
}

export async function requireOwner(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompanyAllowUnpaid(request);
  if (viewer instanceof Response) return viewer;
  if (viewer.role !== "admin") {
    return accessDenied("This page is not available.");
  }
  return viewer;
}

export async function requireApprover(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  if (!runsPayroll(viewer.role) && viewer.role !== "manager") {
    return accessDenied("Managers and company admins only.");
  }
  return viewer;
}

export async function requireHiring(request: Request): Promise<CompanyViewer | Response> {
  const viewer = await requireCompany(request);
  if (viewer instanceof Response) return viewer;
  if (!canManageHiring(viewer.role)) {
    return accessDenied("Company admins, managers, and payroll specialists only.");
  }
  return viewer;
}

export function viewerJson(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: privateHeaders });
}

export function hidePay<T extends { payRate?: number; laborCost?: number; withholdingRate?: number; tips?: number }>(row: T): T {
  const next = { ...row };
  if ("payRate" in next) next.payRate = 0;
  if ("laborCost" in next) next.laborCost = 0;
  if ("withholdingRate" in next) next.withholdingRate = 0;
  return next;
}

export function hideEmployeePay(employee: Employee): Employee {
  return {
    ...employee,
    payRate: 0,
    withholdingRate: 0,
    retirementRate: 0,
    bankAccountLast4: "",
    bankRouting: undefined,
    bankAccount: undefined,
    bankAccountType: undefined,
  };
}
