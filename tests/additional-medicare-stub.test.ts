import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { runPayrollForCompany } from "../src/lib/payroll-run";
import { loadPrintableStub } from "../src/lib/paystubs";

describe("Additional Medicare on printable pay stubs and W-2 summary", () => {
  it("exposes 0.9% Additional Medicare on PrintableStub and reconciles gross to net", async () => {
    const email = `addl-med-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
    const { account } = await createPasswordAccount({
      name: "Owner",
      email,
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    const company = await createCompany(`AddlMed Co ${Date.now()}`, accountSub(account), email, "self", "office", "weekly");
    await sql("update companies set subscription_status = 'active' where id = $1", [company.id]);

    const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 limit 1", [company.id]))[0];
    const emp = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, worker_type, prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages, prior_ytd_futa_wages)
         values ($1, 'Carlos', 'Vega', 'Director', $2, 125, 0, 0, 'weekly', 'staff', 'employee', '432-555-0199', $3, '2026-01-01', 'active', 'w2', 2026, 198000, 176100, 7000)
         returning id`,
        [company.id, dept.id, `carlos-${Date.now()}@example.com`],
      )
    )[0];

    for (const day of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status)
         values ($1, $2, '08:00', '16:00', 0, 'approved')`,
        [emp.id, day],
      );
    }

    const run = await runPayrollForCompany({
      companyId: company.id,
      actorSub: accountSub(account),
      actorEmail: email,
      start: "2026-12-14",
      end: "2026-12-20",
      frequency: "weekly",
    });

    const stub = await loadPrintableStub(company.id, run.runId, emp.id);
    assert.equal(stub.grossPay, 5000);
    // $198,000 prior YTD + $5,000 = $203,000 -> $3,000 above $200,000 * 0.9% = $27.00
    assert.equal(stub.additionalMedicare, 27);
    assert.equal(stub.ytd.additionalMedicare, 27);
    const totalTaxes =
      stub.federalWithholding + stub.stateWithholding + stub.socialSecurity + stub.medicare + stub.additionalMedicare;
    const expectedNet = Math.round((stub.grossPay - totalTaxes - stub.retirementEmployee - stub.otherDeductions) * 100) / 100;
    assert.equal(stub.netPay, expectedNet);
  });
});
