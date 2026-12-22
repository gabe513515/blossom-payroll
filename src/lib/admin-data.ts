import { sql } from "./db";
import { planByTier } from "./plans";

export type SubscriptionBucket = "active" | "trial" | "free";

export type AdminOverview = {
  companies: number;
  users: number;
  employees: number;
  payrollRuns: number;
  subscriptions: {
    active: number;
    trial: number;
    free: number;
  };
};

export type AdminCompanyRow = {
  id: number;
  name: string;
  industry: string;
  createdAt: string;
  ownerEmails: string[];
  userCount: number;
  employeeCount: number;
  payrollRunCount: number;
  planTier: string | null;
  planName: string;
  subscriptionStatus: string;
  subscriptionBucket: SubscriptionBucket;
};

export type AdminCompanyDetail = AdminCompanyRow & {
  users: Array<{ email: string; name: string; role: string }>;
  departments: Array<{ name: string; employeeCount: number; roles: string[] }>;
  recentPayrollRuns: Array<{
    id: number;
    periodStart: string;
    periodEnd: string;
    status: string;
    payFrequency: string;
    grossTotal: number;
    netTotal: number;
    processedAt: string | null;
    paidAt: string | null;
  }>;
  billing: {
    planTier: string | null;
    planName: string;
    status: string;
    currentPeriodEnd: string | null;
  };
};

function asNumber(value: string | number | null | undefined): number {
  return Number(value ?? 0);
}

function asIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function asDateLabel(value: Date | string | null | undefined): string {
  const iso = asIso(value);
  return iso ? iso.slice(0, 10) : "";
}

export function subscriptionBucket(status: string | null | undefined, planTier: string | null | undefined): SubscriptionBucket {
  const normalized = (status ?? "").trim().toLowerCase();
  if (normalized === "trialing" || normalized === "trial") return "trial";
  if (normalized === "active") return "active";
  if (!planTier && !normalized) return "free";
  if (!normalized || normalized === "canceled" || normalized === "cancelled" || normalized === "incomplete_expired") {
    return "free";
  }
  return "free";
}

function planName(tier: string | null | undefined): string {
  return planByTier(tier ?? "")?.name ?? "Free";
}

function statusLabel(status: string | null | undefined, bucket: SubscriptionBucket): string {
  const normalized = (status ?? "").trim();
  if (normalized) return normalized;
  return bucket === "free" ? "free" : bucket;
}

export async function readAdminOverview(): Promise<AdminOverview> {
  const [companies, users, employees, payrollRuns, billing] = await Promise.all([
    sql<{ count: string | number }>("select count(*) as count from companies"),
    sql<{ count: string | number }>(
      `select count(*) as count from (
         select lower(email) as email from password_accounts where email <> ''
         union
         select lower(email) as email from company_admins where email <> ''
         union
         select lower(email) as email from employees where email <> ''
         union
         select lower(email) as email from firm_members where email <> ''
       ) accounts`,
    ),
    sql<{ count: string | number }>("select count(*) as count from employees"),
    sql<{ count: string | number }>("select count(*) as count from pay_runs"),
    sql<{ plan_tier: string | null; subscription_status: string | null }>(
      "select plan_tier, subscription_status from companies",
    ),
  ]);

  const subscriptions = { active: 0, trial: 0, free: 0 };
  for (const row of billing) {
    subscriptions[subscriptionBucket(row.subscription_status, row.plan_tier)] += 1;
  }

  return {
    companies: asNumber(companies[0]?.count),
    users: asNumber(users[0]?.count),
    employees: asNumber(employees[0]?.count),
    payrollRuns: asNumber(payrollRuns[0]?.count),
    subscriptions,
  };
}

async function ownerEmailsByCompany(): Promise<Map<number, string[]>> {
  const rows = await sql<{ company_id: number; email: string }>(
    "select company_id, email from company_admins where email <> '' order by email",
  );
  const map = new Map<number, string[]>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (!email) continue;
    const list = map.get(row.company_id) ?? [];
    if (!list.includes(email)) list.push(email);
    map.set(row.company_id, list);
  }
  return map;
}

async function userCountsByCompany(): Promise<Map<number, number>> {
  const rows = await sql<{ company_id: number; email: string }>(
    `select company_id, lower(email) as email from company_admins where email <> ''
     union
     select company_id, lower(email) as email from employees where email <> ''`,
  );
  const sets = new Map<number, Set<string>>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (!email) continue;
    const set = sets.get(row.company_id) ?? new Set<string>();
    set.add(email);
    sets.set(row.company_id, set);
  }
  const counts = new Map<number, number>();
  for (const [companyId, emails] of sets) counts.set(companyId, emails.size);
  return counts;
}

export async function listAdminCompanies(): Promise<AdminCompanyRow[]> {
  const [companies, owners, userCounts, employees, runs] = await Promise.all([
    sql<{
      id: number;
      name: string;
      industry: string | null;
      created_at: Date | string;
      plan_tier: string | null;
      subscription_status: string | null;
    }>("select id, name, industry, created_at, plan_tier, subscription_status from companies order by name, id"),
    ownerEmailsByCompany(),
    userCountsByCompany(),
    sql<{ company_id: number; count: string | number }>(
      "select company_id, count(*) as count from employees group by company_id",
    ),
    sql<{ company_id: number; count: string | number }>(
      "select company_id, count(*) as count from pay_runs group by company_id",
    ),
  ]);

  const employeeCounts = new Map(employees.map((row) => [row.company_id, asNumber(row.count)]));
  const runCounts = new Map(runs.map((row) => [row.company_id, asNumber(row.count)]));

  return companies.map((row) => {
    const bucket = subscriptionBucket(row.subscription_status, row.plan_tier);
    return {
      id: row.id,
      name: row.name,
      industry: (row.industry ?? "").trim(),
      createdAt: asDateLabel(row.created_at),
      ownerEmails: owners.get(row.id) ?? [],
      userCount: userCounts.get(row.id) ?? 0,
      employeeCount: employeeCounts.get(row.id) ?? 0,
      payrollRunCount: runCounts.get(row.id) ?? 0,
      planTier: row.plan_tier,
      planName: planName(row.plan_tier),
      subscriptionStatus: statusLabel(row.subscription_status, bucket),
      subscriptionBucket: bucket,
    };
  });
}

export async function readAdminCompany(companyId: number): Promise<AdminCompanyDetail | null> {
  const companies = await listAdminCompanies();
  const company = companies.find((row) => row.id === companyId);
  if (!company) return null;

  const [admins, employees, departments, runs, billing] = await Promise.all([
    sql<{ email: string }>("select email from company_admins where company_id = $1 order by email", [companyId]),
    sql<{ email: string; first_name: string; last_name: string; app_role: string; role: string }>(
      `select email, first_name, last_name, app_role, role
       from employees
       where company_id = $1
       order by last_name, first_name, email`,
      [companyId],
    ),
    sql<{ name: string; role: string | null; employee_count: string | number }>(
      `select d.name, e.role, count(e.id) as employee_count
       from departments d
       left join employees e on e.department_id = d.id and e.company_id = d.company_id
       where d.company_id = $1
       group by d.name, e.role
       order by d.name, e.role`,
      [companyId],
    ),
    sql<{
      id: number;
      period_start: Date | string;
      period_end: Date | string;
      status: string;
      pay_frequency: string | null;
      gross_total: string | number;
      net_total: string | number;
      processed_at: Date | string | null;
      paid_at: Date | string | null;
    }>(
      `select id, period_start, period_end, status, pay_frequency, gross_total, net_total, processed_at, paid_at
       from pay_runs
       where company_id = $1
       order by processed_at desc, id desc
       limit 8`,
      [companyId],
    ),
    sql<{ plan_tier: string | null; subscription_status: string | null; current_period_end: Date | string | null }>(
      "select plan_tier, subscription_status, current_period_end from companies where id = $1",
      [companyId],
    ),
  ]);

  const users: AdminCompanyDetail["users"] = [];
  const seen = new Set<string>();
  for (const admin of admins) {
    const email = admin.email.trim().toLowerCase();
    if (!email || seen.has(`admin:${email}`)) continue;
    seen.add(`admin:${email}`);
    users.push({ email, name: email, role: "admin" });
  }
  for (const employee of employees) {
    const email = employee.email.trim().toLowerCase();
    const name = `${employee.first_name} ${employee.last_name}`.trim() || email;
    users.push({
      email,
      name,
      role: employee.app_role === "manager" ? "manager" : employee.role || "employee",
    });
  }

  const departmentMap = new Map<string, { employeeCount: number; roles: Set<string> }>();
  for (const row of departments) {
    const current = departmentMap.get(row.name) ?? { employeeCount: 0, roles: new Set<string>() };
    current.employeeCount += asNumber(row.employee_count);
    if (row.role) current.roles.add(row.role);
    departmentMap.set(row.name, current);
  }

  const bill = billing[0];
  const bucket = subscriptionBucket(bill?.subscription_status, bill?.plan_tier);

  return {
    ...company,
    users,
    departments: [...departmentMap.entries()].map(([name, value]) => ({
      name,
      employeeCount: value.employeeCount,
      roles: [...value.roles],
    })),
    recentPayrollRuns: runs.map((run) => ({
      id: run.id,
      periodStart: asDateLabel(run.period_start),
      periodEnd: asDateLabel(run.period_end),
      status: run.status,
      payFrequency: run.pay_frequency || "biweekly",
      grossTotal: asNumber(run.gross_total),
      netTotal: asNumber(run.net_total),
      processedAt: asIso(run.processed_at),
      paidAt: asIso(run.paid_at),
    })),
    billing: {
      planTier: bill?.plan_tier ?? null,
      planName: planName(bill?.plan_tier),
      status: statusLabel(bill?.subscription_status, bucket),
      currentPeriodEnd: asIso(bill?.current_period_end),
    },
  };
}
