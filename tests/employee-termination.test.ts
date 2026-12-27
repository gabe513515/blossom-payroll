import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as signin } from "../src/app/api/auth/signin/route";
import { POST as terminateRoute } from "../src/app/api/employees/[id]/terminate/route";
import { POST as rehireRoute } from "../src/app/api/employees/[id]/rehire/route";
import { POST as createShiftRoute } from "../src/app/api/shifts/route";
import { PATCH as updateShiftRoute } from "../src/app/api/shifts/[id]/route";
import { POST as createTimesheetRoute } from "../src/app/api/timesheets/route";
import { POST as createPunchRoute } from "../src/app/api/punches/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { employeeCount } from "../src/lib/billing";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { previewPayroll } from "../src/lib/payroll-data";
import { runPayrollForCompany } from "../src/lib/payroll-run";
import { recordPunch } from "../src/lib/punches";
import { getEmployee } from "../src/lib/queries";
import { listJobRoles } from "../src/lib/roles";
import { w2ReadinessChecklist, yearEndSummaryCsv } from "../src/lib/year-end";

const PASSWORD = "correct-horse-battery";

function req(method: string, url: string, body: unknown, cookie: string) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

function cookieOf(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0];
}

async function signInAs(email: string): Promise<string> {
  const res = await signin(
    new Request("http://127.0.0.1/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
  assert.equal(res.status, 200);
  return cookieOf(res);
}

async function setupCompanyAndStaff() {
  const suffix = Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  const ownerEmail = `term-owner-${suffix}@example.com`;
  const empEmail = `term-emp-${suffix}@example.com`;
  const otherEmail = `term-other-${suffix}@example.com`;

  const { account: ownerAcc } = await createPasswordAccount({
    name: "Owner",
    email: ownerEmail,
    password: PASSWORD,
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [ownerAcc.id]);
  const company = await createCompany("Term Test Bakery", accountSub(ownerAcc), ownerEmail, "self", "restaurant", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);

  const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
  const roles = await listJobRoles(company.id);

  const empRow = (
    await sql<{ id: number }>(
      `insert into employees (company_id, first_name, last_name, role, role_id, department_id, pay_rate, phone, email, hire_date, status, app_role, access_level, pay_frequency)
       values ($1, 'Alex', 'Rivera', $2, $3, $4, 20, '432-555-0101', $5, '2026-01-05', 'active', 'employee', 'staff', 'weekly')
       returning id`,
      [company.id, roles[0].name, roles[0].id, dept.id, empEmail],
    )
  )[0];

  const otherRow = (
    await sql<{ id: number }>(
      `insert into employees (company_id, first_name, last_name, role, role_id, department_id, pay_rate, phone, email, hire_date, status, app_role, access_level, pay_frequency)
       values ($1, 'Jordan', 'Lee', $2, $3, $4, 22, '432-555-0102', $5, '2026-01-05', 'active', 'employee', 'staff', 'weekly')
       returning id`,
      [company.id, roles[0].name, roles[0].id, dept.id, otherEmail],
    )
  )[0];

  const { account: empAcc } = await createPasswordAccount({
    name: "Alex Rivera",
    email: empEmail,
    password: PASSWORD,
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [empAcc.id]);

  return {
    company,
    ownerEmail,
    ownerSub: accountSub(ownerAcc),
    ownerCookie: await signInAs(ownerEmail),
    empId: empRow.id,
    empEmail,
    empCookie: await signInAs(empEmail),
    otherId: otherRow.id,
    deptId: dept.id,
  };
}

describe("Employee termination, final pay, enforcement, and rehire", () => {
  it("blocks regular employees from terminating, allows admin termination, removes future shifts, blocks clock-in/shifts, handles final pay, preserves history, and allows rehire", async () => {
    const ctx = await setupCompanyAndStaff();

    // 1. Regular employee cannot terminate anyone
    const empTry = await terminateRoute(
      req("POST", `http://127.0.0.1/api/employees/${ctx.otherId}/terminate`, {
        terminatedAt: "2026-12-12",
        terminationType: "involuntary",
      }, ctx.empCookie),
      { params: Promise.resolve({ id: String(ctx.otherId) }) },
    );
    assert.equal(empTry.status, 403);

    // 2. Seed a past shift + future shift + approved timesheet for final pay + an earlier 2025 pay run for year-end CSV test
    await sql(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes)
       values ($1, $2, '2026-12-10', '09:00', '17:00', 'Past shift'),
              ($1, $2, '2026-12-28', '09:00', '17:00', 'Future shift')`,
      [ctx.empId, ctx.deptId],
    );
    const otherShift = (
      await sql<{ id: number }>(
        `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes)
         values ($1, $2, '2026-12-29', '09:00', '17:00', 'Other shift') returning id`,
        [ctx.otherId, ctx.deptId],
      )
    )[0];

    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, '2026-12-10', '09:00', '17:00', 0, 'approved', '', 0)`,
      [ctx.empId],
    );

    // Also add an older 2025 pay run & stub to verify yearEndSummaryCsv doesn't mix years!
    const oldRun = (
      await sql<{ id: number }>(
        `insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency)
         values ($1, '2025-12-08', '2025-12-14', 'paid', 500, 420, 'weekly') returning id`,
        [ctx.company.id],
      )
    )[0];
    await sql(
      `insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer, federal_withholding, state_withholding, social_security, medicare, other_deductions)
       values ($1, $2, 25, 0, 20, 500, 0, 0, 500, 80, 420, 500, 0, 0, 0, 40, 0, 31, 9, 0)`,
      [oldRun.id, ctx.empId],
    );

    // Count active staff before termination
    assert.equal(await employeeCount(ctx.company.id), 2);

    // 3. Admin terminates employee with includeInFinalPay = true
    const termRes = await terminateRoute(
      req("POST", `http://127.0.0.1/api/employees/${ctx.empId}/terminate`, {
        terminatedAt: "2026-12-12",
        terminationType: "voluntary",
        terminationReason: "Moved out of state",
        includeInFinalPay: true,
      }, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(ctx.empId) }) },
    );
    assert.equal(termRes.status, 200);
    const termBody = (await termRes.json()) as { employee: { status: string; terminatedAt: string; terminationType: string; terminationReason: string; includeInFinalPay: boolean }; removedFutureShifts: number };
    assert.equal(termBody.employee.status, "terminated");
    assert.equal(termBody.employee.terminatedAt, "2026-12-12");
    assert.equal(termBody.employee.terminationType, "voluntary");
    assert.equal(termBody.employee.terminationReason, "Moved out of state");
    assert.equal(termBody.employee.includeInFinalPay, true);
    assert.equal(termBody.removedFutureShifts, 1);

    // Active headcount dropped to 1
    assert.equal(await employeeCount(ctx.company.id), 1);

    // Past shift preserved, future shift removed
    const shiftsLeft = await sql<{ shift_date: string }>("select shift_date::text as shift_date from shifts where employee_id = $1", [ctx.empId]);
    assert.equal(shiftsLeft.length, 1);
    assert.equal(shiftsLeft[0].shift_date.slice(0, 10), "2026-12-10");

    // 4. Terminated employee cannot clock in (direct recordPunch & API)
    await assert.rejects(
      () =>
        recordPunch({
          companyId: ctx.company.id,
          employeeId: ctx.empId,
          actorSub: ctx.ownerSub,
          actorEmail: ctx.empEmail,
          punchType: "clock_in",
        }),
      /Terminated or inactive employees cannot clock in/,
    );
    // Fresh sign-in by terminated employee still cannot clock in (403)
    const freshEmpCookie = await signInAs(ctx.empEmail);
    const punchApiRes = await createPunchRoute(
      req("POST", "http://127.0.0.1/api/punches", { punchType: "clock_in" }, freshEmpCookie),
    );
    assert.equal(punchApiRes.status, 403);

    // 5. Terminated employee cannot be scheduled on new shifts OR reassigned existing shifts
    const newShiftRes = await createShiftRoute(
      req("POST", "http://127.0.0.1/api/shifts", {
        employeeId: ctx.empId,
        date: "2026-12-30",
        startTime: "09:00",
        endTime: "17:00",
      }, ctx.ownerCookie),
    );
    assert.equal(newShiftRes.status, 400);

    const reassignRes = await updateShiftRoute(
      req("PATCH", `http://127.0.0.1/api/shifts/${otherShift.id}`, {
        employeeId: ctx.empId,
        date: "2026-12-29",
        startTime: "09:00",
        endTime: "17:00",
      }, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(otherShift.id) }) },
    );
    assert.equal(reassignRes.status, 400);

    // 6. Cannot add a timesheet after termination date
    const lateTsRes = await createTimesheetRoute(
      req("POST", "http://127.0.0.1/api/timesheets", {
        employeeId: ctx.empId,
        workDate: "2026-12-15",
        clockIn: "09:00",
        clockOut: "17:00",
        breakMinutes: 0,
        status: "approved",
        editReason: "Attempted hours after termination",
      }, ctx.ownerCookie),
    );
    assert.equal(lateTsRes.status, 400);

    // 7. Final pay run includes terminated employee while includeInFinalPay is true, then clears the flag
    const preview1 = await previewPayroll(ctx.company.id, "2026-12-07", "2026-12-13", "weekly");
    assert.equal(preview1.stubs.length, 1);
    assert.equal(preview1.stubs[0].employeeId, ctx.empId);
    assert.equal(preview1.stubs[0].grossPay, 160);

    const runResult = await runPayrollForCompany({
      companyId: ctx.company.id,
      start: "2026-12-07",
      end: "2026-12-13",
      frequency: "weekly",
      actorSub: ctx.ownerSub,
      actorEmail: ctx.ownerEmail,
    });
    assert.equal(runResult.grossTotal, 160);

    const afterFinalPay = await getEmployee(ctx.company.id, ctx.empId);
    assert.equal(afterFinalPay?.status, "terminated");
    assert.equal(afterFinalPay?.includeInFinalPay, false);

    // 8. Subsequent regular payroll excludes the terminated employee
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, '2026-12-16', '09:00', '17:00', 0, 'approved', '', 0)`,
      [ctx.otherId],
    );
    const preview2 = await previewPayroll(ctx.company.id, "2026-12-14", "2026-12-20", "weekly");
    assert.equal(preview2.stubs.length, 1);
    assert.equal(preview2.stubs[0].employeeId, ctx.otherId);

    // 9. Historical pay stubs & year-end W-2 summary are preserved AND year-scoped accurately!
    const csv2026 = await yearEndSummaryCsv(ctx.company.id, "2026");
    assert.match(csv2026, /Alex Rivera,2026,160\.00/);
    assert.doesNotMatch(csv2026, /Alex Rivera,2026,660\.00/); // must NOT include 2025's $500 stub!

    const checklist = await w2ReadinessChecklist(ctx.company.id, "2026");
    assert.ok(checklist.some((row) => row.employeeId === ctx.empId), "terminated employee who earned 2026 wages stays in W-2 readiness checklist");

    // 10. Rehire restores active status and allows scheduling & clocking in again
    const rehireRes = await rehireRoute(
      req("POST", `http://127.0.0.1/api/employees/${ctx.empId}/rehire`, {}, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(ctx.empId) }) },
    );
    assert.equal(rehireRes.status, 200);
    const rehired = await getEmployee(ctx.company.id, ctx.empId);
    assert.equal(rehired?.status, "active");
    assert.ok(rehired?.rehiredAt);
    assert.equal(await employeeCount(ctx.company.id), 2);

    const shiftAfterRehire = await createShiftRoute(
      req("POST", "http://127.0.0.1/api/shifts", {
        employeeId: ctx.empId,
        date: "2026-12-30",
        startTime: "09:00",
        endTime: "17:00",
      }, ctx.ownerCookie),
    );
    assert.equal(shiftAfterRehire.status, 201);
  });
});
