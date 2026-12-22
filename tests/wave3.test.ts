import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getPayroll } from "../src/app/api/payroll/route";
import { POST as autoRun } from "../src/app/api/payroll/auto-run/route";
import { POST as applyToOpening } from "../src/app/api/apply/[openingId]/route";
import { GET as getBilling } from "../src/app/api/billing/route";
import { GET as getDashboard } from "../src/app/api/dashboard/route";
import { GET as getAlerts } from "../src/app/api/alerts/route";
import { accountSub, createOnboardingPasswordAccount, createPasswordAccount } from "../src/lib/accounts";
import { maybeRunAutomaticPayroll, saveAutoPayrollSettings } from "../src/lib/auto-payroll";
import { publicCareersBySlug, submitPublicApplication } from "../src/lib/careers";
import { createCompany } from "../src/lib/companies";
import { lastClosedPayPeriod, businessToday } from "../src/lib/dates";
import { sql } from "../src/lib/db";
import { latestMailTo } from "../src/lib/mail-outbox";
import {
  acceptOffer,
  completeI9Section2,
  createOffer,
  declineOffer,
  markAccountCreated,
  saveI9Section1,
  saveOnboardingDetails,
} from "../src/lib/offers";
import { PLANS, formatPlanPrice, launchOfferActive } from "../src/lib/plans";
import { lookupPromoCode } from "../src/lib/promo";
import { listJobRoles } from "../src/lib/roles";
import { createSessionCookie } from "../src/lib/session";

async function paidCompany(label: string, schedule: "weekly" | "biweekly" = "weekly") {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Wave Three Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "office", schedule);
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email, name: company.name };
}

function tokenFromMail(body: string, html: string, path: string): string {
  const fromPath = path.split("/onboarding/")[1];
  if (fromPath) return fromPath;
  const match = `${body}\n${html}`.match(/\/onboarding\/([A-Za-z0-9_-]+)/);
  assert.ok(match?.[1], "offer email should contain the secure onboarding link");
  return match[1];
}

describe("wave 3 pricing", () => {
  it("publishes clean $49 / $99 / $199 prices and keeps manual promo codes", async () => {
    assert.equal(launchOfferActive(new Date("2026-12-22T12:00:00Z")), false);
    assert.deepEqual(
      PLANS.map((plan) => plan.monthlyPrice),
      [49, 99, 199],
    );
    assert.equal(formatPlanPrice(49), "$49");
    assert.equal(formatPlanPrice(99), "$99");
    assert.equal(formatPlanPrice(199), "$199");
    assert.equal(formatPlanPrice(1990), "$1,990");
    const promo = await lookupPromoCode("launch50");
    assert.equal(promo?.percentOff, 50);
    const owner = await paidCompany("pricing");
    const billing = await getBilling(new Request("http://127.0.0.1/api/billing", { headers: { cookie: owner.cookie } }));
    assert.equal(billing.status, 200);
    const payload = (await billing.json()) as { launchOffer: boolean; plans: Array<{ monthlyPrice: number; launchPrice: number }> };
    assert.equal(payload.launchOffer, false);
    assert.deepEqual(
      payload.plans.map((plan) => plan.monthlyPrice),
      [49, 99, 199],
    );
    assert.deepEqual(
      payload.plans.map((plan) => plan.launchPrice),
      [49, 99, 199],
    );
  });
});

describe("wave 3 hiring and I-9", () => {
  it("takes a public application through offer, account, I-9 Section 1, and manager Section 2", async () => {
    const owner = await paidCompany("hire");
    const slugRow = (await sql<{ careers_slug: string }>("select careers_slug from companies where id = $1", [owner.companyId]))[0];
    assert.ok(slugRow?.careers_slug);
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    const opening = (
      await sql<{ id: number }>(
        `insert into job_openings (company_id, title, department_id, pay_min, pay_max, status, summary)
         values ($1, 'Front Desk', $2, 16, 18, 'open', 'Greet guests') returning id`,
        [owner.companyId, department.id],
      )
    )[0];
    const careers = await publicCareersBySlug(slugRow.careers_slug);
    assert.equal(careers.openings.some((item) => item.id === opening.id), true);

    const applied = await applyToOpening(
      new Request(`http://127.0.0.1/api/apply/${opening.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstName: "Riley",
          lastName: "Ng",
          email: `riley-${Date.now()}@example.com`,
          phone: "432-555-0199",
          notes: "Weekend availability",
        }),
      }),
      { params: Promise.resolve({ openingId: String(opening.id) }) },
    );
    assert.equal(applied.status, 201);
    const candidate = (
      await sql<{ id: number; email: string; stage: string }>(
        "select id, email, stage from candidates where opening_id = $1 order by id desc limit 1",
        [opening.id],
      )
    )[0];
    assert.equal(candidate.stage, "applied");

    const roles = await listJobRoles(owner.companyId);
    const created = await createOffer(owner.companyId, owner.name, "user:test", {
      firstName: "Riley",
      lastName: "Ng",
      email: candidate.email,
      phone: "432-555-0199",
      roleId: roles[0].id,
      departmentId: department.id,
      payRate: 16,
      payFrequency: "weekly",
      startDate: "2026-12-22",
      candidateId: candidate.id,
    });
    const mail = await latestMailTo(candidate.email);
    assert.ok(mail);
    const token = tokenFromMail(mail.body, mail.html, created.email.onboardingPath);
    await acceptOffer(token, "Riley Ng");
    await createOnboardingPasswordAccount({
      email: candidate.email,
      name: "Riley Ng",
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    await markAccountCreated(token);
    await saveOnboardingDetails(token, {
      phone: "432-555-0199",
      addressLine1: "100 Main",
      city: "Midland",
      state: "TX",
      postalCode: "79701",
      emergencyName: "Pat Ng",
      emergencyPhone: "432-555-0101",
      emergencyRelation: "Sibling",
      w4FilingStatus: "single",
      w4ExtraWithholding: 0,
    });
    await saveI9Section1(token, {
      legalFirstName: "Riley",
      legalLastName: "Ng",
      address: "100 Main, Midland, TX 79701",
      dateOfBirth: "1998-04-12",
      citizenship: "us_citizen",
      attested: true,
      signature: "Riley Ng",
    });
    const employee = (await sql<{ id: number }>("select id from employees where company_id = $1 and email = $2", [owner.companyId, candidate.email]))[0];
    const before = (
      await sql<{ done: boolean | number; i9_status: string }>(
        `select t.done, o.i9_status
         from onboarding_tasks t
         join employee_onboarding o on o.employee_id = t.employee_id
         where t.employee_id = $1 and t.title = 'I-9 Verification'`,
        [employee.id],
      )
    )[0];
    assert.equal(before.i9_status, "section_1_complete");
    assert.equal(Boolean(before.done), false);

    await completeI9Section2(owner.companyId, employee.id, {
      listType: "A",
      listATitle: "U.S. Passport",
      listAAuthority: "U.S. Department of State",
      listANumber: "A1234567",
      listAExpires: "2030-01-01",
      firstDay: "2026-12-22",
      employerName: "Wave Three Owner",
      employerTitle: "Hiring manager",
    });
    const after = (
      await sql<{ done: boolean | number; i9_status: string; i9_employer_name: string }>(
        `select t.done, o.i9_status, o.i9_employer_name
         from onboarding_tasks t
         join employee_onboarding o on o.employee_id = t.employee_id
         where t.employee_id = $1 and t.title = 'I-9 Verification'`,
        [employee.id],
      )
    )[0];
    assert.equal(after.i9_status, "verified");
    assert.equal(Boolean(after.done), true);
    assert.equal(after.i9_employer_name, "Wave Three Owner");
  });

  it("stops onboarding when the candidate declines the offer", async () => {
    const owner = await paidCompany("decline");
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    const opening = (
      await sql<{ id: number }>(
        `insert into job_openings (company_id, title, department_id, pay_min, pay_max, status, summary)
         values ($1, 'Cook', $2, 15, 17, 'open', 'Kitchen') returning id`,
        [owner.companyId, department.id],
      )
    )[0];
    const email = `decline-${Date.now()}@example.com`;
    await submitPublicApplication({
      openingId: opening.id,
      firstName: "Sam",
      lastName: "Ortiz",
      email,
      phone: "432-555-0111",
      notes: "Nights",
    });
    const candidate = (await sql<{ id: number }>("select id from candidates where email = $1", [email]))[0];
    const roles = await listJobRoles(owner.companyId);
    const created = await createOffer(owner.companyId, owner.name, "user:test", {
      firstName: "Sam",
      lastName: "Ortiz",
      email,
      roleId: roles[0].id,
      departmentId: department.id,
      payRate: 15,
      startDate: "2026-12-22",
      candidateId: candidate.id,
    });
    const mail = await latestMailTo(email);
    assert.ok(mail);
    const token = tokenFromMail(mail.body, mail.html, created.email.onboardingPath);
    const declined = await declineOffer(token, "Accepted another role");
    assert.equal(declined.onboardingStatus, "offer_declined");
    const stage = (await sql<{ stage: string }>("select stage from candidates where id = $1", [candidate.id]))[0];
    assert.equal(stage.stage, "declined");
  });
});

describe("wave 3 payroll", () => {
  it("lets owners switch weekly or biweekly payroll and run automatic payroll when clear", async () => {
    const owner = await paidCompany("auto", "weekly");
    await saveAutoPayrollSettings(owner.companyId, { enabled: true, runDay: 0, paySchedule: "weekly" });
    const settings = await sql<{ pay_schedule: string; auto_payroll_enabled: boolean | number }>(
      "select pay_schedule, auto_payroll_enabled from companies where id = $1",
      [owner.companyId],
    );
    assert.equal(settings[0].pay_schedule, "weekly");
    assert.equal(settings[0].auto_payroll_enabled === true || settings[0].auto_payroll_enabled === 1, true);

    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    const employee = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
         values ($1, 'Auto', 'Worker', 'Associate', $2, 20, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $3, '2026-12-01', 'active')
         returning id`,
        [owner.companyId, department.id, `auto-worker-${Date.now()}@example.com`],
      )
    )[0];
    await sql(
      `insert into employee_onboarding (company_id, employee_id, onboarding_status, i9_status, w4_filing_status)
       values ($1, $2, 'verified', 'verified', 'single')`,
      [owner.companyId, employee.id],
    );
    const closed = lastClosedPayPeriod(businessToday("America/Chicago"), "weekly");
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, $2, '09:00', '17:00', 30, 'approved', '', 0)`,
      [employee.id, closed.start],
    );

    const pausedCompany = await paidCompany("paused", "biweekly");
    await saveAutoPayrollSettings(pausedCompany.companyId, { enabled: true, runDay: 0, paySchedule: "biweekly" });
    const pausedDept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [pausedCompany.companyId]))[0];
    const pausedEmp = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
         values ($1, 'Needs', 'I9', 'Associate', $2, 18, 0.18, 0, 'biweekly', 'staff', 'employee', '432-555-0100', $3, '2026-12-01', 'active')
         returning id`,
        [pausedCompany.companyId, pausedDept.id, `needs-i9-${Date.now()}@example.com`],
      )
    )[0];
    const biweekly = lastClosedPayPeriod(businessToday("America/Chicago"), "biweekly");
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, $2, '09:00', '17:00', 30, 'approved', '', 0)`,
      [pausedEmp.id, biweekly.start],
    );
    const paused = await maybeRunAutomaticPayroll(pausedCompany.companyId);
    assert.equal(paused.paused, true);
    assert.match(paused.reason, /I-9|W-4/);

    const ran = await maybeRunAutomaticPayroll(owner.companyId);
    assert.equal(ran.ran, true);
    const run = (
      await sql<{ status: string }>(
        "select status from pay_runs where company_id = $1 and period_start = $2 and period_end = $3",
        [owner.companyId, closed.start, closed.end],
      )
    )[0];
    assert.equal(run.status, "paid");

    const payroll = await getPayroll(
      new Request(`http://127.0.0.1/api/payroll?start=${closed.start}&end=${closed.end}&frequency=weekly`, {
        headers: { cookie: owner.cookie },
      }),
    );
    assert.equal(payroll.status, 200);
    const body = (await payroll.json()) as { autoPayroll?: { enabled: boolean }; paySchedule: string };
    assert.equal(body.paySchedule, "weekly");
    assert.equal(body.autoPayroll?.enabled, true);

    const cron = await autoRun(
      new Request("http://127.0.0.1/api/payroll/auto-run", {
        method: "POST",
        headers: { cookie: owner.cookie },
      }),
    );
    assert.equal(cron.status, 200);
  });

  it("returns 403 when an employee hits payroll or auto-run", async () => {
    const owner = await paidCompany("roles3");
    const workerEmail = `staff-${Date.now()}@example.com`;
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    await sql(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
       values ($1, 'Staff', 'Lee', 'Associate', $2, 16, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $3, '2026-12-01', 'active')`,
      [owner.companyId, department.id, workerEmail],
    );
    const { account } = await createPasswordAccount({ name: "Staff Lee", email: workerEmail, password: "correct-horse-battery", termsAccepted: true });
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
    const cookie = (
      await createSessionCookie(new Request("http://127.0.0.1/"), {
        sub: accountSub(account),
        email: workerEmail,
        name: "Staff Lee",
        emailVerified: true,
      })
    ).split(";")[0];
    const payroll = await getPayroll(new Request("http://127.0.0.1/api/payroll?start=2026-12-14&end=2026-12-20", { headers: { cookie } }));
    assert.equal(payroll.status, 403);
    const auto = await autoRun(new Request("http://127.0.0.1/api/payroll/auto-run", { method: "POST", headers: { cookie } }));
    assert.equal(auto.status, 403);
    const billing = await getBilling(new Request("http://127.0.0.1/api/billing", { headers: { cookie } }));
    assert.equal(billing.status, 403);
  });

  it("loads dashboard and alerts without a 500", async () => {
    const owner = await paidCompany("alerts");
    const dashboard = await getDashboard(new Request("http://127.0.0.1/api/dashboard", { headers: { cookie: owner.cookie } }));
    const alerts = await getAlerts(new Request("http://127.0.0.1/api/alerts", { headers: { cookie: owner.cookie } }));
    assert.equal(dashboard.status, 200);
    assert.equal(alerts.status, 200);
  });
});
