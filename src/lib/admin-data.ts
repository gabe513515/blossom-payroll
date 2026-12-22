import { sendMail, type MailResult } from "./mail";
import { sql } from "./db";
import { industryLabel } from "./industries";
import { centsToDollars, effectiveMonthlyPriceCents, stripeClient } from "./billing";
import { planByTier } from "./plans";
import { HttpError } from "./validate";

export type SubscriptionBucket = "active" | "trial" | "past_due" | "canceled" | "free";

export type AdminOverview = {
  companies: number;
  users: number;
  employees: number;
  payrollRuns: number;
  estimatedMrr: number;
  subscriptions: {
    active: number;
    trial: number;
    pastDue: number;
    canceled: number;
    free: number;
  };
  plans: {
    starter: number;
    growth: number;
    scale: number;
    free: number;
  };
};

export type AdminCompanyRow = {
  id: number;
  name: string;
  industry: string;
  industryLabel: string;
  createdAt: string;
  ownerName: string;
  ownerEmail: string;
  ownerEmails: string[];
  userCount: number;
  employeeCount: number;
  payrollRunCount: number;
  planTier: string | null;
  planName: string;
  subscriptionStatus: string;
  subscriptionLabel: string;
  subscriptionBucket: SubscriptionBucket;
  monthlyPrice: number | null;
  customMonthlyPrice: number | null;
  customPricingNote: string;
};

export type AdminCompanyDetail = AdminCompanyRow & {
  paySchedule: string;
  users: Array<{ email: string; name: string; role: string; verified: boolean }>;
  rolesCount: number;
  lastPayrollRunAt: string | null;
  billing: {
    planTier: string | null;
    planName: string;
    status: string;
    statusLabel: string;
    currentPeriodEnd: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    billingEmail: string;
    monthlyPrice: number | null;
    customMonthlyPrice: number | null;
    customPricingNote: string;
  };
};

export type TerminationEmail = {
  to: string;
  subject: string;
  body: string;
  status: MailResult["status"];
  detail: string;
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

function asCents(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const cents = Number(value);
  return Number.isFinite(cents) ? Math.round(cents) : null;
}

export function subscriptionBucket(status: string | null | undefined, planTier: string | null | undefined): SubscriptionBucket {
  const normalized = (status ?? "").trim().toLowerCase();
  if (normalized === "trialing" || normalized === "trial") return "trial";
  if (normalized === "active") return "active";
  if (normalized === "past_due" || normalized === "unpaid") return "past_due";
  if (normalized === "canceled" || normalized === "cancelled" || normalized === "incomplete_expired") return "canceled";
  if (!planTier && !normalized) return "free";
  if (!normalized) return "free";
  return "free";
}

export function subscriptionLabel(bucket: SubscriptionBucket, status: string | null | undefined): string {
  if (bucket === "active") return "Active";
  if (bucket === "trial") return "Trialing";
  if (bucket === "past_due") return "Past Due";
  if (bucket === "canceled") return "Canceled";
  if (bucket === "free") return "Free";
  return (status ?? "").trim() || "Free";
}

function planName(tier: string | null | undefined): string {
  return planByTier(tier ?? "")?.name ?? "Free";
}

function planKey(tier: string | null | undefined): keyof AdminOverview["plans"] {
  if (tier === "starter" || tier === "growth" || tier === "scale") return tier;
  return "free";
}

export async function readAdminOverview(): Promise<AdminOverview> {
  const [companies, users, employees, payrollRuns, billing] = await Promise.all([
    sql<{ count: string | number }>("select count(*) as count from companies where deleted_at is null"),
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
    sql<{
      plan_tier: string | null;
      subscription_status: string | null;
      custom_monthly_price_cents: number | string | null;
    }>("select plan_tier, subscription_status, custom_monthly_price_cents from companies"),
  ]);

  const subscriptions = { active: 0, trial: 0, pastDue: 0, canceled: 0, free: 0 };
  const plans = { starter: 0, growth: 0, scale: 0, free: 0 };
  let estimatedMrrCents = 0;

  for (const row of billing) {
    const bucket = subscriptionBucket(row.subscription_status, row.plan_tier);
    if (bucket === "active") subscriptions.active += 1;
    else if (bucket === "trial") subscriptions.trial += 1;
    else if (bucket === "past_due") subscriptions.pastDue += 1;
    else if (bucket === "canceled") subscriptions.canceled += 1;
    else subscriptions.free += 1;

    plans[planKey(row.plan_tier)] += 1;

    if (bucket === "active") {
      const cents = effectiveMonthlyPriceCents(row.plan_tier, asCents(row.custom_monthly_price_cents));
      if (cents != null) estimatedMrrCents += cents;
    }
  }

  return {
    companies: asNumber(companies[0]?.count),
    users: asNumber(users[0]?.count),
    employees: asNumber(employees[0]?.count),
    payrollRuns: asNumber(payrollRuns[0]?.count),
    estimatedMrr: centsToDollars(estimatedMrrCents),
    subscriptions,
    plans,
  };
}

async function ownerAccountsByCompany(): Promise<Map<number, Array<{ email: string; name: string }>>> {
  const rows = await sql<{ company_id: number; email: string; name: string | null }>(
    `select a.company_id, lower(a.email) as email, p.name
     from company_admins a
     left join password_accounts p on lower(p.email) = lower(a.email)
     where a.email <> ''
     order by a.email`,
  );
  const map = new Map<number, Array<{ email: string; name: string }>>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (!email) continue;
    const list = map.get(row.company_id) ?? [];
    if (!list.some((item) => item.email === email)) {
      list.push({ email, name: (row.name ?? "").trim() || email });
    }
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

function monthlyPriceDollars(planTier: string | null, customCents: number | null): number | null {
  const cents = effectiveMonthlyPriceCents(planTier, customCents);
  return cents == null ? null : centsToDollars(cents);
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
      custom_monthly_price_cents: number | string | null;
      custom_pricing_note: string | null;
    }>(
      `select id, name, industry, created_at, plan_tier, subscription_status,
              custom_monthly_price_cents, custom_pricing_note
       from companies
       where deleted_at is null
       order by name, id`,
    ),
    ownerAccountsByCompany(),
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
    const ownerList = owners.get(row.id) ?? [];
    const customCents = asCents(row.custom_monthly_price_cents);
    return {
      id: row.id,
      name: row.name,
      industry: (row.industry ?? "").trim(),
      industryLabel: industryLabel(row.industry),
      createdAt: asDateLabel(row.created_at),
      ownerName: ownerList[0]?.name ?? "",
      ownerEmail: ownerList[0]?.email ?? "",
      ownerEmails: ownerList.map((item) => item.email),
      userCount: userCounts.get(row.id) ?? 0,
      employeeCount: employeeCounts.get(row.id) ?? 0,
      payrollRunCount: runCounts.get(row.id) ?? 0,
      planTier: row.plan_tier,
      planName: planName(row.plan_tier),
      subscriptionStatus: (row.subscription_status ?? "").trim() || bucket,
      subscriptionLabel: subscriptionLabel(bucket, row.subscription_status),
      subscriptionBucket: bucket,
      monthlyPrice: monthlyPriceDollars(row.plan_tier, customCents),
      customMonthlyPrice: customCents == null ? null : centsToDollars(customCents),
      customPricingNote: (row.custom_pricing_note ?? "").trim(),
    };
  });
}

async function payScheduleForCompany(companyId: number): Promise<string> {
  const rows = await sql<{ pay_frequency: string | null; count: string | number }>(
    `select pay_frequency, count(*) as count
     from employees
     where company_id = $1
     group by pay_frequency`,
    [companyId],
  );
  const frequencies = rows
    .filter((row) => asNumber(row.count) > 0)
    .map((row) => (row.pay_frequency === "daily" ? "daily" : "biweekly"));
  const unique = [...new Set(frequencies)];
  if (unique.length === 0) return "Not set";
  if (unique.length > 1) return "Mixed biweekly and daily";
  return unique[0] === "daily" ? "Daily" : "Biweekly";
}

export async function readAdminCompany(companyId: number): Promise<AdminCompanyDetail | null> {
  const companies = await listAdminCompanies();
  const company = companies.find((row) => row.id === companyId);
  if (!company) return null;

  const [admins, employees, roles, lastRun, billing, paySchedule] = await Promise.all([
    sql<{ email: string }>("select email from company_admins where company_id = $1 order by email", [companyId]),
    sql<{ email: string; first_name: string; last_name: string; app_role: string; role: string }>(
      `select email, first_name, last_name, app_role, role
       from employees
       where company_id = $1
       order by last_name, first_name, email`,
      [companyId],
    ),
    sql<{ count: string | number }>("select count(*) as count from job_roles where company_id = $1", [companyId]),
    sql<{ processed_at: Date | string | null }>(
      `select processed_at from pay_runs where company_id = $1 order by processed_at desc, id desc limit 1`,
      [companyId],
    ),
    sql<{
      plan_tier: string | null;
      subscription_status: string | null;
      current_period_end: Date | string | null;
      stripe_customer_id: string | null;
      stripe_subscription_id: string | null;
      custom_monthly_price_cents: number | string | null;
      custom_pricing_note: string | null;
    }>(
      `select plan_tier, subscription_status, current_period_end, stripe_customer_id, stripe_subscription_id,
              custom_monthly_price_cents, custom_pricing_note
       from companies
       where id = $1`,
      [companyId],
    ),
    payScheduleForCompany(companyId),
  ]);

  const emails = [
    ...admins.map((row) => row.email.trim().toLowerCase()),
    ...employees.map((row) => row.email.trim().toLowerCase()),
  ].filter(Boolean);
  const uniqueEmails = [...new Set(emails)];
  const accounts =
    uniqueEmails.length === 0
      ? []
      : await sql<{ email: string; name: string; email_verified: boolean | number; company_confirmed: boolean | number }>(
          `select email, name, email_verified, company_confirmed
           from password_accounts
           where lower(email) in (${uniqueEmails.map((_, index) => `$${index + 1}`).join(", ")})`,
          uniqueEmails,
        );
  const accountByEmail = new Map(
    accounts.map((row) => [
      row.email.trim().toLowerCase(),
      {
        name: row.name,
        verified: Boolean(row.email_verified) || Boolean(row.company_confirmed),
      },
    ]),
  );

  const users: AdminCompanyDetail["users"] = [];
  const seen = new Set<string>();
  for (const admin of admins) {
    const email = admin.email.trim().toLowerCase();
    if (!email || seen.has(`admin:${email}`)) continue;
    seen.add(`admin:${email}`);
    const account = accountByEmail.get(email);
    users.push({
      email,
      name: account?.name || email,
      role: "admin",
      verified: account?.verified ?? false,
    });
  }
  for (const employee of employees) {
    const email = employee.email.trim().toLowerCase();
    const name = `${employee.first_name} ${employee.last_name}`.trim() || email;
    const account = email ? accountByEmail.get(email) : undefined;
    users.push({
      email,
      name,
      role: employee.app_role === "manager" ? "manager" : employee.role || "employee",
      verified: account?.verified ?? false,
    });
  }

  const bill = billing[0];
  const bucket = subscriptionBucket(bill?.subscription_status, bill?.plan_tier);
  const customCents = asCents(bill?.custom_monthly_price_cents);

  return {
    ...company,
    paySchedule,
    users,
    rolesCount: asNumber(roles[0]?.count),
    lastPayrollRunAt: asIso(lastRun[0]?.processed_at),
    billing: {
      planTier: bill?.plan_tier ?? null,
      planName: planName(bill?.plan_tier),
      status: (bill?.subscription_status ?? "").trim() || bucket,
      statusLabel: subscriptionLabel(bucket, bill?.subscription_status),
      currentPeriodEnd: asIso(bill?.current_period_end),
      stripeCustomerId: bill?.stripe_customer_id ?? null,
      stripeSubscriptionId: bill?.stripe_subscription_id ?? null,
      billingEmail: company.ownerEmail,
      monthlyPrice: monthlyPriceDollars(bill?.plan_tier ?? null, customCents),
      customMonthlyPrice: customCents == null ? null : centsToDollars(customCents),
      customPricingNote: (bill?.custom_pricing_note ?? "").trim(),
    },
  };
}

export async function updateCompanyPricing(
  companyId: number,
  customMonthlyPriceCents: number | null,
  customPricingNote: string,
): Promise<AdminCompanyDetail> {
  const existing = await sql<{ id: number }>("select id from companies where id = $1", [companyId]);
  if (!existing[0]) throw new HttpError(404, "Company was not found.");
  await sql(
    `update companies
     set custom_monthly_price_cents = $2, custom_pricing_note = $3
     where id = $1`,
    [companyId, customMonthlyPriceCents, customPricingNote],
  );
  const detail = await readAdminCompany(companyId);
  if (!detail) throw new HttpError(404, "Company was not found.");
  return detail;
}

function terminationEmailBody(companyName: string, reason: string): { subject: string; body: string } {
  const subject = `Blossom Payroll service ended for ${companyName}`;
  const reasonBlock = reason
    ? `\nNote from Blossom Payroll:\n${reason}\n`
    : "";
  const body = `Hello,

This message confirms that Blossom Payroll service for ${companyName} has been ended by the platform owner.

The company workspace, employee records, payroll history, and billing access for ${companyName} are no longer available on Blossom Payroll.
${reasonBlock}
If you have questions about this change, reply to this email or contact Blossom Payroll at https://blossompayroll.com.

Thank you,
Blossom Payroll
https://blossompayroll.com`;
  return { subject, body };
}

async function cancelStripeSubscription(subscriptionId: string | null): Promise<void> {
  if (!subscriptionId) return;
  const stripe = stripeClient();
  if (!stripe) return;
  try {
    await stripe.subscriptions.cancel(subscriptionId);
  } catch {
    // Local records are still removed if Stripe is unavailable or the subscription is already gone.
  }
}

async function deleteCompanyRecords(companyId: number): Promise<void> {
  await sql("delete from employee_onboarding where company_id = $1", [companyId]);
  await sql("delete from hire_offers where company_id = $1", [companyId]);
  await sql(
    `delete from pay_stubs
     where pay_run_id in (select id from pay_runs where company_id = $1)
        or employee_id in (select id from employees where company_id = $1)`,
    [companyId],
  );
  await sql("delete from timesheets where employee_id in (select id from employees where company_id = $1)", [companyId]);
  await sql(
    `delete from shifts
     where employee_id in (select id from employees where company_id = $1)
        or department_id in (select id from departments where company_id = $1)`,
    [companyId],
  );
  await sql("delete from pto_requests where company_id = $1", [companyId]);
  await sql(
    "delete from employee_benefits where employee_id in (select id from employees where company_id = $1)",
    [companyId],
  );
  await sql(
    "delete from onboarding_tasks where employee_id in (select id from employees where company_id = $1)",
    [companyId],
  );
  await sql(
    "delete from candidates where opening_id in (select id from job_openings where company_id = $1)",
    [companyId],
  );
  await sql("update employees set role_id = null where company_id = $1", [companyId]);
  await sql("delete from employees where company_id = $1", [companyId]);
  await sql("delete from job_roles where company_id = $1", [companyId]);
  await sql("delete from job_openings where company_id = $1", [companyId]);
  await sql("delete from pay_runs where company_id = $1", [companyId]);
  await sql("delete from benefits where company_id = $1", [companyId]);
  await sql("delete from policies where company_id = $1", [companyId]);
  await sql("delete from departments where company_id = $1", [companyId]);
  await sql("delete from company_invites where company_id = $1", [companyId]);
  await sql("delete from company_specialists where company_id = $1", [companyId]);
  await sql("delete from firm_active_company where company_id = $1", [companyId]);
  await sql("delete from company_admins where company_id = $1", [companyId]);
  await sql("delete from companies where id = $1", [companyId]);
}

export async function terminateCompany(
  companyId: number,
  confirmName: string,
  reason: string,
): Promise<{
  companyName: string;
  ownerEmails: string[];
  emailSent: boolean;
  emails: TerminationEmail[];
}> {
  const company = (
    await sql<{
      id: number;
      name: string;
      stripe_subscription_id: string | null;
    }>("select id, name, stripe_subscription_id from companies where id = $1", [companyId])
  )[0];
  if (!company) throw new HttpError(404, "Company was not found.");
  if (confirmName.trim() !== company.name) {
    throw new HttpError(400, "Type the company name to confirm removal.");
  }

  const owners = await sql<{ email: string }>(
    "select email from company_admins where company_id = $1 and email <> '' order by email",
    [companyId],
  );
  const ownerEmails = [...new Set(owners.map((row) => row.email.trim().toLowerCase()).filter(Boolean))];
  const notice = terminationEmailBody(company.name, reason);

  await cancelStripeSubscription(company.stripe_subscription_id);
  await sql(
    `update companies
     set deleted_at = now(), retention_until = now() + interval '90 days', deletion_reason = $2
     where id = $1`,
    [companyId, reason],
  );
  void deleteCompanyRecords;

  const emails: TerminationEmail[] = [];
  for (const to of ownerEmails) {
    const result = await sendMail({
      to,
      subject: notice.subject,
      text: notice.body,
      html: `<p style="margin:0;font-size:15px;line-height:1.7;color:#10233f;white-space:pre-wrap;">${notice.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`,
    });
    emails.push({
      to,
      subject: notice.subject,
      body: notice.body,
      status: result.status,
      detail:
        result.status === "preview"
          ? "No email provider is configured on this host. Copy this termination notice and share it with the company admin."
          : result.detail,
    });
  }

  return {
    companyName: company.name,
    ownerEmails,
    emailSent: emails.length > 0 && emails.every((item) => item.status === "sent"),
    emails,
  };
}
