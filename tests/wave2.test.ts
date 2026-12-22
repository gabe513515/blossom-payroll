import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PATCH as patchTimesheet } from "../src/app/api/timesheets/[id]/route";
import { GET as getPaystub } from "../src/app/api/paystubs/[runId]/[employeeId]/route";
import { GET as getPayroll } from "../src/app/api/payroll/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { previewPayroll } from "../src/lib/payroll-data";
import { deductPtoOnApproval, ensurePtoBalance } from "../src/lib/pto";
import { createSessionCookie } from "../src/lib/session";
import { pickupDrop, requestDrop, saveShiftSwapSettings } from "../src/lib/shift-board";

async function paidCompany(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Wave Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email };
}

async function addEmployee(companyId: number, first: string, role: "employee" | "manager", email: string) {
  const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId]))[0];
  const inserted = await sql<{ id: number }>(
    `insert into employees
      (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
     values ($1, $2, 'Lee', 'Associate', $3, 20, 0.18, 0, 'weekly', 'staff', $4, '432-555-0100', $5, '2026-12-01', 'active')
     returning id`,
    [companyId, first, department.id, role, email],
  );
  return inserted[0].id;
}

async function employeeCookie(email: string, name: string) {
  const { account } = await createPasswordAccount({ name, email, password: "correct-horse-battery", termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  return (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name,
      emailVerified: true,
    })
  ).split(";")[0];
}

describe("wave 2 role access", () => {
  it("returns 403 when an employee hits manager payroll routes or another employee's stub", async () => {
    const owner = await paidCompany("roles");
    const workerEmail = `worker-${Date.now()}@example.com`;
    const otherEmail = `other-${Date.now()}@example.com`;
    const workerId = await addEmployee(owner.companyId, "Worker", "employee", workerEmail);
    const otherId = await addEmployee(owner.companyId, "Other", "employee", otherEmail);
    const cookie = await employeeCookie(workerEmail, "Worker Lee");

    const payroll = await getPayroll(new Request("http://127.0.0.1/api/payroll?start=2026-12-14&end=2026-12-20", { headers: { cookie } }));
    assert.equal(payroll.status, 403);

    const timesheet = await sql<{ id: number }>(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, '2026-12-15', '09:00', '17:00', 0, 'pending', '', 0) returning id`,
      [workerId],
    );
    const approve = await patchTimesheet(
      new Request(`http://127.0.0.1/api/timesheets/${timesheet[0].id}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      }),
      { params: Promise.resolve({ id: String(timesheet[0].id) }) },
    );
    assert.equal(approve.status, 403);

    const run = await sql<{ id: number }>(
      `insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency)
       values ($1, '2026-12-14', '2026-12-20', 'processed', 100, 80, 'weekly') returning id`,
      [owner.companyId],
    );
    await sql(
      `insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay)
       values ($1, $2, 8, 0, 20, 160, 0, 0, 160, 20, 140)`,
      [run[0].id, otherId],
    );
    const stub = await getPaystub(
      new Request(`http://127.0.0.1/api/paystubs/${run[0].id}/${otherId}`, { headers: { cookie } }),
      { params: Promise.resolve({ runId: String(run[0].id), employeeId: String(otherId) }) },
    );
    assert.equal(stub.status, 403);
  });
});

describe("wave 2 shift drop", () => {
  it("keeps the original employee assigned until a teammate picks the shift up", async () => {
    const owner = await paidCompany("drop");
    const first = await addEmployee(owner.companyId, "Alex", "employee", `alex-${Date.now()}@example.com`);
    const second = await addEmployee(owner.companyId, "Blair", "employee", `blair-${Date.now()}@example.com`);
    const department = (await sql<{ id: number }>("select department_id as id from employees where id = $1", [first]))[0];
    const shift = await sql<{ id: number }>(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes)
       values ($1, $2, '2026-12-22', '09:00', '17:00', '') returning id`,
      [first, department.id],
    );
    await saveShiftSwapSettings(owner.companyId, { enabled: true, requiresManager: true });
    const board = await requestDrop(owner.companyId, first, shift[0].id, "Need coverage");
    const stillAssigned = await sql<{ employee_id: number }>("select employee_id from shifts where id = $1", [shift[0].id]);
    assert.equal(stillAssigned[0].employee_id, first);
    assert.equal(board.openDrops.length, 1);
    await pickupDrop(owner.companyId, second, board.openDrops[0].id);
    const after = await sql<{ employee_id: number }>("select employee_id from shifts where id = $1", [shift[0].id]);
    assert.equal(after[0].employee_id, second);
  });
});

describe("wave 2 PTO balances", () => {
  it("deducts PTO hours when a request is approved", async () => {
    const owner = await paidCompany("pto");
    const employeeId = await addEmployee(owner.companyId, "Casey", "employee", `casey-${Date.now()}@example.com`);
    const startBalance = await ensurePtoBalance(owner.companyId, employeeId);
    const request = await sql<{ id: number }>(
      `insert into pto_requests (company_id, employee_id, starts_on, ends_on, status, note, hours)
       values ($1, $2, '2026-12-22', '2026-12-23', 'pending', '', 16) returning id`,
      [owner.companyId, employeeId],
    );
    await deductPtoOnApproval(owner.companyId, request[0].id);
    const after = await ensurePtoBalance(owner.companyId, employeeId);
    assert.equal(after, startBalance - 16);
  });
});

describe("wave 2 payroll totals and overtime", () => {
  it("honors the company weekly overtime threshold and reports cash needed", async () => {
    const owner = await paidCompany("ot");
    const employeeId = await addEmployee(owner.companyId, "Drew", "employee", `drew-${Date.now()}@example.com`);
    await sql("update company_timekeeping set overtime_weekly_hours = 30, overtime_multiplier = 1.5 where company_id = $1", [owner.companyId]);
    await sql(
      `insert into employee_onboarding (company_id, employee_id, w4_filing_status, w4_extra_withholding)
       values ($1, $2, 'single', 0)`,
      [owner.companyId, employeeId],
    );
    for (const workDate of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
         values ($1, $2, '09:00', '17:00', 0, 'approved', '', 0)`,
        [employeeId, workDate],
      );
    }
    const preview = await previewPayroll(owner.companyId, "2026-12-14", "2026-12-20", "weekly");
    const stub = preview.stubs.find((row) => row.employeeId === employeeId);
    assert.ok(stub);
    assert.equal(stub.regularHours, 30);
    assert.equal(stub.overtimeHours, 10);
    assert.ok(stub.grossPay > 0);
    const cash = stub.netPay + stub.withholding + stub.retirementEmployee + (stub.otherDeductions ?? 0) + (stub.socialSecurity ?? 0) + (stub.medicare ?? 0) + stub.retirementEmployer;
    assert.ok(cash > stub.netPay);
  });
});
