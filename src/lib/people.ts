import { sql } from "./db";
import { getEmployee } from "./queries";
import { businessToday } from "./dates";
import type { Benefit, BenefitEnrollment, Candidate, JobOpening, OnboardingTask, Promotion } from "./types";

function num(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

export const ONBOARDING_TEMPLATE = [
  ["Handbook acknowledgment", "Signed the employee handbook and code of conduct."],
  ["Clock-in profile", "Clock-in profile created and first punch watched."],
  ["Uniform and name pin", "Uniform issued and name pin confirmed."],
  ["Safety walkthrough", "Exits, extinguishers, first aid, and chemical cabinet reviewed."],
  ["Shadow shifts", "Two shadow shifts with the trainer."],
  ["Benefits election", "Medical, dental, and PTO eligibility reviewed."],
  ["401(k) election", "Contribution choice recorded. The company adds 3% only if the employee contributes."],
  ["Direct deposit", "Payroll deposit details confirmed."],
  ["I-9 Verification", "Manager reviews Form I-9 Section 1 and verifies Section 2 documents."],
] as const;

export async function startOnboarding(companyId: number, employeeId: number) {
  for (const [index, task] of ONBOARDING_TEMPLATE.entries()) {
    await sql(
      `insert into onboarding_tasks (employee_id, title, detail, done, sort_order)
       values ($1, $2, $3, false, $4)`,
      [employeeId, task[0], task[1], index + 1],
    );
  }
  const benefits = await sql<{ id: number; name: string }>(
    "select id, name from benefits where company_id = $1",
    [companyId],
  );
  for (const benefit of benefits) {
    await sql(
      `insert into employee_benefits (employee_id, benefit_id, status)
       values ($1, $2, $3)
       on conflict (employee_id, benefit_id) do nothing`,
      [employeeId, benefit.id, "eligible"],
    );
  }
}

export async function listBenefits(companyId: number): Promise<Benefit[]> {
  const rows = await sql<{
    id: number;
    name: string;
    category: string;
    summary: string;
    details: string;
    employer_paid: string;
  }>("select id, name, category, summary, details, employer_paid from benefits where company_id = $1 order by id", [companyId]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    summary: row.summary,
    details: row.details,
    employerPaid: row.employer_paid,
  }));
}

export async function listEnrollments(companyId: number): Promise<BenefitEnrollment[]> {
  const rows = await sql<{
    employee_id: number;
    employee_name: string;
    benefit_id: number;
    benefit_name: string;
    status: BenefitEnrollment["status"];
    retirement_rate: string | number;
  }>(
    `select eb.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            eb.benefit_id, b.name as benefit_name, eb.status, e.retirement_rate
     from employee_benefits eb
     join employees e on e.id = eb.employee_id
     join benefits b on b.id = eb.benefit_id
     where e.company_id = $1
     order by e.last_name, b.id`,
    [companyId],
  );
  return rows.map((row) => ({
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    benefitId: row.benefit_id,
    benefitName: row.benefit_name,
    status: row.status,
    retirementRate: num(row.retirement_rate),
  }));
}

type OpeningRow = {
  id: number;
  title: string;
  department_id: number;
  department_name: string;
  pay_min: string | number;
  pay_max: string | number;
  status: JobOpening["status"];
  summary: string;
};

function mapOpening(row: OpeningRow): JobOpening {
  return {
    id: row.id,
    title: row.title,
    departmentId: row.department_id,
    departmentName: row.department_name,
    payMin: num(row.pay_min),
    payMax: num(row.pay_max),
    status: row.status,
    summary: row.summary,
  };
}

const openingSelect = `select o.id, o.title, o.department_id, d.name as department_name, o.pay_min, o.pay_max, o.status, o.summary
     from job_openings o
     join departments d on d.id = o.department_id and d.company_id = o.company_id`;

export async function listOpenings(companyId: number): Promise<JobOpening[]> {
  const rows = await sql<OpeningRow>(
    `${openingSelect}
     where o.company_id = $1
     order by o.status, o.title`,
    [companyId],
  );
  return rows.map(mapOpening);
}

export async function getOpening(companyId: number, id: number): Promise<JobOpening | null> {
  const rows = await sql<OpeningRow>(
    `${openingSelect}
     where o.company_id = $1 and o.id = $2`,
    [companyId, id],
  );
  return rows[0] ? mapOpening(rows[0]) : null;
}

export async function listCandidates(companyId: number): Promise<Candidate[]> {
  const rows = await sql<{
    id: number;
    opening_id: number;
    opening_title: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    stage: Candidate["stage"];
    notes: string;
    employee_id: number | null;
  }>(
    `select c.id, c.opening_id, o.title as opening_title, c.first_name, c.last_name, c.email, c.phone,
            c.stage, c.notes, c.employee_id
     from candidates c
     join job_openings o on o.id = c.opening_id
     where o.company_id = $1
     order by c.stage, c.last_name`,
    [companyId],
  );
  return rows.map((row) => ({
    id: row.id,
    openingId: row.opening_id,
    openingTitle: row.opening_title,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    stage: row.stage,
    notes: row.notes,
    employeeId: row.employee_id,
  }));
}

export async function listOnboarding(companyId: number): Promise<OnboardingTask[]> {
  const rows = await sql<{
    id: number;
    employee_id: number;
    employee_name: string;
    title: string;
    detail: string;
    done: boolean;
    sort_order: number;
  }>(
    `select t.id, t.employee_id, e.first_name || ' ' || e.last_name as employee_name,
            t.title, t.detail, t.done, t.sort_order
     from onboarding_tasks t
     join employees e on e.id = t.employee_id
     where e.company_id = $1
     order by e.last_name, t.sort_order`,
    [companyId],
  );
  return rows.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    title: row.title,
    detail: row.detail,
    done: Boolean(row.done),
    sortOrder: row.sort_order,
  }));
}

async function companyMailingAddress(companyId: number): Promise<string> {
  const rows = await sql<{ address: string }>(
    `select address from company_worksites
     where company_id = $1
     order by is_primary desc, id
     limit 1`,
    [companyId],
  );
  return rows[0]?.address?.trim() || "";
}

export async function employeeRecord(companyId: number, employeeId: number, companyName: string, taxYear?: number) {
  const employee = await getEmployee(companyId, employeeId);
  if (!employee) return null;
  const [benefits, tasks, stubs] = await Promise.all([
    sql<{
      benefit_id: number;
      name: string;
      category: string;
      summary: string;
      status: BenefitEnrollment["status"];
    }>(
      `select b.id as benefit_id, b.name, b.category, b.summary, eb.status
       from benefits b
       left join employee_benefits eb on eb.benefit_id = b.id and eb.employee_id = $1
       where b.company_id = $2
       order by b.id`,
      [employeeId, companyId],
    ),
    listOnboarding(companyId).then((rows) => rows.filter((row) => row.employeeId === employeeId)),
    sql<{
      period_start: string;
      period_end: string;
      status: string;
      regular_hours: string | number;
      overtime_hours: string | number;
      gross_pay: string | number;
      tips: string | number;
      withholding: string | number;
      retirement_employee: string | number;
      retirement_employer: string | number;
      net_pay: string | number;
      paid_at: string | null;
    }>(
      `select r.period_start::text as period_start, r.period_end::text as period_end, r.status,
              s.regular_hours, s.overtime_hours, s.gross_pay, s.tips, s.withholding,
              s.retirement_employee, s.retirement_employer, s.net_pay, r.paid_at::text as paid_at
       from pay_stubs s
       join pay_runs r on r.id = s.pay_run_id
       where s.employee_id = $1 and r.company_id = $2
       order by r.period_start desc`,
      [employeeId, companyId],
    ),
  ]);

  const year = taxYear ?? Number(businessToday().slice(0, 4));
  const yearStubs = stubs.filter((stub) => stub.period_start.startsWith(String(year)) && (stub.status === "paid" || stub.status === "processed"));
  const hasPriorYtd = employee.priorYtdYear === year;
  const priorGross = hasPriorYtd ? (employee.priorYtdGross ?? 0) : 0;
  const priorWithheld =
    hasPriorYtd && employee.workerType !== "1099"
      ? (employee.priorYtdFedWithholding ?? 0) + (employee.priorYtdStateWithholding ?? 0)
      : 0;
  const wages = yearStubs.reduce((sum, stub) => sum + num(stub.gross_pay) - num(stub.retirement_employee), 0) + priorGross;
  const withheld = yearStubs.reduce((sum, stub) => sum + num(stub.withholding), 0) + priorWithheld;
  const tips = yearStubs.reduce((sum, stub) => sum + num(stub.tips), 0);
  const deferrals = yearStubs.reduce((sum, stub) => sum + num(stub.retirement_employee), 0);
  const employerRetirement = yearStubs.reduce((sum, stub) => sum + num(stub.retirement_employer), 0);

  return {
    employee,
    benefits: benefits.map((row) => ({
      benefitId: row.benefit_id,
      name: row.name,
      category: row.category,
      summary: row.summary,
      status: row.status ?? "eligible",
    })),
    onboarding: tasks,
    stubs: stubs.map((stub) => ({
      start: stub.period_start.slice(0, 10),
      end: stub.period_end.slice(0, 10),
      status: stub.status,
      regularHours: num(stub.regular_hours),
      overtimeHours: num(stub.overtime_hours),
      grossPay: num(stub.gross_pay),
      tips: num(stub.tips),
      withholding: num(stub.withholding),
      retirementEmployee: num(stub.retirement_employee),
      retirementEmployer: num(stub.retirement_employer),
      netPay: num(stub.net_pay),
      paidAt: stub.paid_at,
    })),
    w2: {
      year,
      employerName: companyName,
      employerAddress: await companyMailingAddress(companyId),
      wages: Math.round(wages * 100) / 100,
      withheld: Math.round(withheld * 100) / 100,
      tips: Math.round(tips * 100) / 100,
      deferrals: Math.round(deferrals * 100) / 100,
      employerRetirement: Math.round(employerRetirement * 100) / 100,
      periods: yearStubs.length,
    },
  };
}

export async function listPromotions(): Promise<Promotion[]> {
  const rows = await sql<{
    id: number;
    title: string;
    summary: string;
    details: string;
    discount_percent: number;
    starts_on: string;
    ends_on: string;
    active: boolean;
  }>(
    `select id, title, summary, details, discount_percent, starts_on::text as starts_on, ends_on::text as ends_on, active
     from promotions
     order by starts_on desc, id`,
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary,
    details: row.details,
    discountPercent: Number(row.discount_percent),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    active: Boolean(row.active),
    live: Boolean(row.active) && row.starts_on <= businessToday() && row.ends_on >= businessToday(),
  }));
}
