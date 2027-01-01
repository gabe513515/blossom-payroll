import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { loadPayroll, previewPayroll } from "../src/lib/payroll-data";
import { calculatePayrollTax, SOCIAL_SECURITY_WAGE_BASE } from "../src/lib/tax";

async function payrollFixture(label: string) {
  const company = await createCompany(`${label} ${Date.now()}`, `user:${label}-${Date.now()}`, `${label}@example.com`, "self", "office", "weekly");
  await sql("update companies set tax_state = 'TX', subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);
  const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
  assert.ok(department);
  const inserted = await sql<{ id: number }>(
    `insert into employees
      (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override)
     values ($1, 'Riley', 'Ng', 'Associate', $2, 40, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $3, '2026-12-01', 'active', '', false)
     returning id`,
    [company.id, department.id, `${label}-${Date.now()}@example.com`],
  );
  const employeeId = inserted[0].id;
  await sql(
    `insert into employee_onboarding (company_id, employee_id, w4_filing_status, w4_extra_withholding)
     values ($1, $2, 'single', 0)`,
    [company.id, employeeId],
  );
  for (const workDate of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, $2, '09:00', '17:00', 0, 'approved', '', 0)`,
      [employeeId, workDate],
    );
  }
  return { companyId: company.id, employeeId };
}

describe("W-4 payroll withholding", () => {
  it("uses IRS brackets for a new single filer instead of a flat 18%", () => {
    const wages = 1000;
    const bracket = calculatePayrollTax({
      taxableWages: wages,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
    });
    const flat = calculatePayrollTax({
      taxableWages: wages,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      legacyRate: 0.18,
    });
    assert.equal(flat.federal, 180);
    assert.notEqual(bracket.federal, 180);
    assert.ok(bracket.federal < flat.federal);
  });

  it("treats married_higher like single brackets and updates withholding when the W-4 changes", async () => {
    const { companyId, employeeId } = await payrollFixture("w4-change");
    const single = await previewPayroll(companyId, "2026-12-14", "2026-12-20", "weekly");
    const singleStub = single.stubs.find((stub) => stub.employeeId === employeeId);
    assert.ok(singleStub);
    const expectedSingle = calculatePayrollTax({
      taxableWages: singleStub.grossPay,
      payFrequency: "weekly",
      filingStatus: "single",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(singleStub.federalWithholding, expectedSingle.federal);
    assert.notEqual(singleStub.federalWithholding, Math.round(singleStub.grossPay * 0.18 * 100) / 100);

    await sql("update employee_onboarding set w4_filing_status = 'married' where employee_id = $1", [employeeId]);
    const married = await previewPayroll(companyId, "2026-12-14", "2026-12-20", "weekly");
    const marriedStub = married.stubs.find((stub) => stub.employeeId === employeeId);
    assert.ok(marriedStub);
    const expectedMarried = calculatePayrollTax({
      taxableWages: marriedStub.grossPay,
      payFrequency: "weekly",
      filingStatus: "married",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(marriedStub.federalWithholding, expectedMarried.federal);
    assert.notEqual(marriedStub.federalWithholding, singleStub.federalWithholding);

    await sql("update employee_onboarding set w4_filing_status = 'married_higher' where employee_id = $1", [employeeId]);
    const higher = await previewPayroll(companyId, "2026-12-14", "2026-12-20", "weekly");
    const higherStub = higher.stubs.find((stub) => stub.employeeId === employeeId);
    assert.ok(higherStub);
    assert.equal(higherStub.federalWithholding, singleStub.federalWithholding);
  });

  it("stops Social Security withholding after the annual wage base", () => {
    const underCap = calculatePayrollTax({
      taxableWages: 1000,
      payFrequency: "biweekly",
      state: "TX",
      ytdSocialSecurityWages: SOCIAL_SECURITY_WAGE_BASE - 400,
    });
    const overCap = calculatePayrollTax({
      taxableWages: 1000,
      payFrequency: "biweekly",
      state: "TX",
      ytdSocialSecurityWages: SOCIAL_SECURITY_WAGE_BASE,
    });
    assert.equal(underCap.socialSecurity, Math.round(400 * 0.062 * 100) / 100);
    assert.equal(overCap.socialSecurity, 0);
  });

  it("leaves existing pay stubs unchanged after a W-4 update", async () => {
    const { companyId, employeeId } = await payrollFixture("w4-stubs");
    const preview = await previewPayroll(companyId, "2026-12-14", "2026-12-20", "weekly");
    const stub = preview.stubs.find((item) => item.employeeId === employeeId);
    assert.ok(stub);
    const run = await sql<{ id: number }>(
      `insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency)
       values ($1, '2026-12-14', '2026-12-20', 'processed', $2, $3, 'weekly')
       returning id`,
      [companyId, stub.grossPay, stub.netPay],
    );
    await sql(
      `insert into pay_stubs
        (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, eligible_wages, retirement_rate, retirement_employee, retirement_employer, federal_withholding, state_withholding, social_security, medicare)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
      [
        run[0].id,
        employeeId,
        stub.regularHours,
        stub.overtimeHours,
        stub.payRate,
        stub.regularPay,
        stub.overtimePay,
        stub.tips,
        stub.grossPay,
        stub.withholding,
        stub.netPay,
        stub.eligibleWages,
        stub.retirementRate,
        stub.retirementEmployee,
        stub.retirementEmployer,
        stub.federalWithholding ?? 0,
        stub.stateWithholding ?? 0,
        stub.socialSecurity ?? 0,
        stub.medicare ?? 0,
      ],
    );

    await sql("update employee_onboarding set w4_filing_status = 'married', w4_extra_withholding = 10 where employee_id = $1", [
      employeeId,
    ]);
    const loaded = await loadPayroll(companyId, "2026-12-14", "2026-12-20", "weekly");
    const stored = loaded.stubs.find((item) => item.employeeId === employeeId);
    assert.ok(stored);
    assert.equal(stored.withholding, stub.withholding);
    assert.equal(stored.federalWithholding, stub.federalWithholding);
    assert.equal(stored.netPay, stub.netPay);
  });
});
