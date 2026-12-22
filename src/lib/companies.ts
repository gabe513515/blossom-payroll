import { sql } from "./db";

const DEFAULT_DEPARTMENTS = [
  ["Management", "#1a6fe0", 1],
  ["Front of House", "#e2558a", 2],
  ["Kitchen", "#2f8fd6", 3],
  ["Bar", "#5b6fe8", 4],
] as const;

const DEFAULT_BENEFITS = [
  ["Medical", "Health", "The company pays the employee premium for the medical plan.", "Coverage starts on the first of the month after 60 days.", "Employee premium paid by the company"],
  ["Dental and vision", "Health", "Preventive dental and an annual vision exam.", "Cleanings twice a year and one vision exam.", "100% of the employee premium"],
  ["Paid time off", "Time off", "PTO accrues after 90 days and can be used for vacation or sick time.", "Requests go through the schedule at least 14 days ahead, except sick call-outs.", "Paid at the regular rate"],
  ["Shift meal", "Workplace", "One meal on every shift of six hours or more.", "The meal is taken on the unpaid break or after clock-out.", "One staff meal per qualifying shift"],
  ["401(k)", "Retirement", "Contribute any amount and the company adds 3% of eligible wages.", "If the employee contributes, the company adds 3%. A 0% election gets no company contribution.", "Additional 3% when the employee contributes"],
  ["Paid sick time", "Time off", "Sick time is paid from the PTO balance when one is available.", "Call out under the attendance policy.", "Paid from accrued PTO"],
] as const;

export async function createCompany(
  name: string,
  sub: string,
  email: string,
  owner: "self" | "invite",
): Promise<{ id: number; name: string }> {
  const inserted = await sql<{ id: number; name: string }>(
    "insert into companies (name) values ($1) returning id, name",
    [name],
  );
  const company = inserted[0];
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

  for (const [department, color, sortOrder] of DEFAULT_DEPARTMENTS) {
    await sql(
      "insert into departments (company_id, name, color, sort_order) values ($1, $2, $3, $4)",
      [company.id, department, color, sortOrder],
    );
  }

  for (const [benefit, category, summary, details, employerPaid] of DEFAULT_BENEFITS) {
    await sql(
      `insert into benefits (company_id, name, category, summary, details, employer_paid)
       values ($1, $2, $3, $4, $5, $6)`,
      [company.id, benefit, category, summary, details, employerPaid],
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
      `${name} uses Blossom Payroll Services for scheduling, timesheets, payroll, pay stubs, W-2s, benefits, and HR. Staff see their own records. The company admin controls pay, timesheets, and payroll.`,
    ],
  );

  return company;
}
