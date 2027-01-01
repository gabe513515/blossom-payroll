import { ensureCareersSlug } from "./careers";
import { markReferralConverted } from "./referrals";
import { sql } from "./db";
import { industryById, type IndustryId } from "./industries";
import { asPayFrequency } from "./pay-schedule";
import type { PayFrequency } from "./types";

const SHARED_BENEFITS = [
  ["Medical", "Health", "The company pays the employee premium for the medical plan.", "Coverage starts on the first of the month after 60 days.", "Employee premium paid by the company"],
  ["Dental and vision", "Health", "Preventive dental and an annual vision exam.", "Cleanings twice a year and one vision exam.", "100% of the employee premium"],
  ["Paid time off", "Time off", "PTO accrues after 90 days and can be used for vacation or sick time.", "Requests go through the schedule at least 14 days ahead, except sick call-outs.", "Paid at the regular rate"],
  ["401(k)", "Retirement", "Contribute any amount and the company adds 3% of eligible wages.", "If the employee contributes, the company adds 3%. A 0% election gets no company contribution.", "Additional 3% when the employee contributes"],
  ["Paid sick time", "Time off", "Sick time is paid from the PTO balance when one is available.", "Call out under the attendance policy.", "Paid from accrued PTO"],
] as const;

const RESTAURANT_BENEFIT = [
  "Shift meal",
  "Workplace",
  "One meal on every shift of six hours or more.",
  "The meal is taken on the unpaid break or after clock-out.",
  "One staff meal per qualifying shift",
] as const;

const WORKPLACE_BENEFIT = [
  "Workplace support",
  "Workplace",
  "The company provides the tools, supplies, and break time needed for the role.",
  "Ask a manager if you need equipment, uniforms, or a schedule change.",
  "Role supplies provided by the company",
] as const;

export async function createCompany(
  name: string,
  sub: string,
  email: string,
  owner: "self" | "invite",
  industry: IndustryId,
  paySchedule: PayFrequency = "biweekly",
  worksite?: { address: string; latitude: number; longitude: number; radiusMeters: number; timezone: string },
): Promise<{ id: number; name: string; industry: IndustryId; paySchedule: PayFrequency }> {
  const setup = industryById(industry);
  const schedule = asPayFrequency(paySchedule);
  const inserted = await sql<{ id: number; name: string; industry: string; pay_schedule: string }>(
    "insert into companies (name, industry, pay_schedule, timezone, subscription_status, billing_exempt) values ($1, $2, $3, $4, 'pending_payment', false) returning id, name, industry, pay_schedule",
    [name, setup.id, schedule, worksite?.timezone || "America/Chicago"],
  );
  const company = inserted[0];
  await ensureCareersSlug(company.id, company.name);
  if (owner === "self") {
    await sql("insert into company_admins (company_id, sub, email) values ($1, $2, $3)", [company.id, sub, email]);
  } else {
    await sql(
      `insert into firm_active_company (sub, company_id) values ($1, $2)
       on conflict (sub) do update set company_id = excluded.company_id`,
      [sub, company.id],
    );
  }

  await sql(
    `insert into company_specialists (company_id, sub)
     select $1, sub from firm_members
     on conflict do nothing`,
    [company.id],
  );
  await sql(
    `insert into company_specialists (company_id, sub) values ($1, $2)
     on conflict do nothing`,
    [company.id, sub],
  );

  for (const department of setup.departments) {
    await sql(
      "insert into departments (company_id, name, color, sort_order) values ($1, $2, $3, $4)",
      [company.id, department.name, department.color, department.sortOrder],
    );
  }

  const departments = await sql<{ id: number; name: string }>(
    "select id, name from departments where company_id = $1",
    [company.id],
  );
  const departmentIds = new Map(departments.map((department) => [department.name, department.id]));
  for (const role of setup.roles) {
    await sql(
      `insert into job_roles (company_id, name, department_id, default_pay_rate, starter_industry)
       values ($1, $2, $3, $4, $5)
       on conflict (company_id, name) do nothing`,
      [company.id, role.name, departmentIds.get(role.department) ?? departments[0]?.id ?? null, role.defaultPayRate, setup.id],
    );
  }

  const benefits = [
    ...SHARED_BENEFITS,
    setup.id === "restaurant" ? RESTAURANT_BENEFIT : WORKPLACE_BENEFIT,
  ];
  for (const [benefit, category, summary, details, employerPaid] of benefits) {
    await sql(
      `insert into benefits (company_id, name, category, summary, details, employer_paid)
       values ($1, $2, $3, $4, $5, $6)`,
      [company.id, benefit, category, summary, details, employerPaid],
    );
  }

  await sql(`insert into company_timekeeping (company_id) values ($1) on conflict (company_id) do nothing`, [company.id]);
  if (worksite) {
    await sql(
      `insert into company_worksites (company_id, name, address, latitude, longitude, radius_meters, timezone, is_primary)
       values ($1, $2, $3, $4, $5, $6, $7, true)`,
      [
        company.id,
        "Primary worksite",
        worksite.address,
        worksite.latitude,
        worksite.longitude,
        worksite.radiusMeters,
        worksite.timezone,
      ],
    );
  }

  await sql(
    `insert into policies (company_id, title, category, summary, body)
     values ($1, $2, $3, $4, $5)`,
    [
      company.id,
      "Employee Handbook",
      "Handbook",
      "Hours, attendance, pay, and who to call.",
      `${name} uses Blossom Payroll for scheduling, timesheets, payroll, pay stubs and year-end totals, benefits, and HR. Staff see their own records. The company admin controls pay, timesheets, payroll, and job roles.`,
    ],
  );

  await markReferralConverted({
    referredEmail: email,
    referredSub: sub,
    referredCompanyId: company.id,
  }).catch(() => undefined);

  return { id: company.id, name: company.name, industry: setup.id, paySchedule: asPayFrequency(company.pay_schedule) };
}
