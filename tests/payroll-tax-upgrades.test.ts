import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { previewPayroll } from "../src/lib/payroll-data";
import { runPayrollForCompany } from "../src/lib/payroll-run";
import { employeeRecord } from "../src/lib/people";
import { getEmployee } from "../src/lib/queries";
import {
  ADDITIONAL_MEDICARE_THRESHOLD,
  calculateEmployerFuta,
  calculatePayrollTax,
  FUTA_NET_RATE,
  FUTA_WAGE_BASE,
  SOCIAL_SECURITY_WAGE_BASE,
  TAX_YEAR,
} from "../src/lib/tax";
import {
  calculateForm940,
  calculateForm941,
  contractor1099Summary,
  contractor1099SummaryCsv,
  form940Csv,
  form941Csv,
  w2ReadinessChecklist,
  yearEndSummaryCsv,
} from "../src/lib/year-end";

async function createPayrollCompany(label: string) {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const company = await createCompany(`${label} ${stamp}`, `user:${label}-${stamp}`, `${label}-${stamp}@example.com`, "self", "office", "weekly");
  await sql("update companies set tax_state = 'TX', subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);
  const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
  assert.ok(dept);
  return { companyId: company.id, departmentId: dept.id, stamp };
}

describe("2026 & 2027 IRS & SSA tax constants", () => {
  it("uses official 2027 $192,300 default Social Security wage base while preserving 2026 $184,500 and 2026 standard deductions", () => {
    assert.equal(TAX_YEAR, 2027);
    assert.equal(SOCIAL_SECURITY_WAGE_BASE, 192_300);
    assert.equal(FUTA_WAGE_BASE, 7_000);
    assert.equal(FUTA_NET_RATE, 0.006);
    assert.equal(ADDITIONAL_MEDICARE_THRESHOLD, 200_000);

    // 2026 standard deductions: $16,100 single, $32,200 married, $24,150 head of household
    const singleAtDeduction = calculatePayrollTax({
      taxableWages: 16_100 / 26,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(singleAtDeduction.federal, 0);

    const marriedAtDeduction = calculatePayrollTax({
      taxableWages: 32_200 / 26,
      payFrequency: "biweekly",
      filingStatus: "married",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(marriedAtDeduction.federal, 0);

    const hohAtDeduction = calculatePayrollTax({
      taxableWages: 24_150 / 26,
      payFrequency: "biweekly",
      filingStatus: "head_of_household",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(hohAtDeduction.federal, 0);

    // Social Security caps at $184,500
    const partialSs = calculatePayrollTax({
      taxableWages: 1_000,
      payFrequency: "weekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 184_000,
      taxYear: 2026,
    });
    assert.equal(partialSs.socialSecurity, 31); // 500 * 0.062

    const cappedSs = calculatePayrollTax({
      taxableWages: 1_000,
      payFrequency: "weekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 184_500,
      taxYear: 2026,
    });
    assert.equal(cappedSs.socialSecurity, 0);
  });

  it("withholds $0 for 1099 contractors and computes $0 FUTA", () => {
    const contractorTax = calculatePayrollTax({
      taxableWages: 2_500,
      payFrequency: "weekly",
      workerType: "1099",
      filingStatus: "single",
      state: "CA",
    });
    assert.deepEqual(contractorTax, { federal: 0, state: 0, socialSecurity: 0, medicare: 0, additionalMedicare: 0, total: 0 });
    assert.equal(calculateEmployerFuta(2_500, 0, "1099").futaTax, 0);
    assert.equal(calculateEmployerFuta(2_500, 6_000, "w2").taxableWages, 1_000);
    assert.equal(calculateEmployerFuta(2_500, 6_000, "w2").futaTax, 6);
  });
});

describe("Mid-year Prior YTD, 1099-NEC, Form 941, and Form 940", () => {
  it("applies prior YTD SS & FUTA caps, isolates 1099 contractors from W-2/941/940, and produces accurate worksheets", async () => {
    const { companyId, departmentId, stamp } = await createPayrollCompany("tax-upgrades");

    // 1. W-2 employee switching mid-year with $184,000 prior SS wages & $6,500 prior FUTA wages in 2026
    const w2Inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type, prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages, prior_ytd_futa_wages, prior_ytd_fed_withholding, prior_ytd_state_withholding)
       values ($1, 'Elena', 'Vance', 'Director', $2, 50, 0, 0, 'weekly', 'staff', 'employee', '432-555-0191', $3, '2026-01-05', 'active', 'TX', false, 'w2', 2026, 200500, 184000, 6500, 35000, 0)
       returning id`,
      [companyId, departmentId, `elena-${stamp}@example.com`],
    );
    const w2Id = w2Inserted[0].id;
    await sql(
      `insert into employee_onboarding (company_id, employee_id, w4_filing_status, w4_extra_withholding)
       values ($1, $2, 'single', 0)`,
      [companyId, w2Id],
    );

    // 2. 1099 contractor paid $800 in Q4 (>= $600 threshold)
    const c1Inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type)
       values ($1, 'Marco', 'Silva', 'Photographer', $2, 40, 0, 0, 'weekly', 'staff', 'employee', '432-555-0192', $3, '2026-10-01', 'active', 'CA', false, '1099')
       returning id`,
      [companyId, departmentId, `marco-${stamp}@example.com`],
    );
    const c1Id = c1Inserted[0].id;

    // 3. 1099 contractor paid $400 (< $600 threshold)
    const c2Inserted = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type)
       values ($1, 'Nora', 'Chen', 'Designer', $2, 40, 0, 0, 'weekly', 'staff', 'employee', '432-555-0193', $3, '2026-10-01', 'active', 'TX', false, '1099')
       returning id`,
      [companyId, departmentId, `nora-${stamp}@example.com`],
    );
    const c2Id = c2Inserted[0].id;

    // Verify getEmployee maps new fields
    const fetchedW2 = await getEmployee(companyId, w2Id);
    assert.equal(fetchedW2?.workerType, "w2");
    assert.equal(fetchedW2?.priorYtdYear, 2026);
    assert.equal(fetchedW2?.priorYtdSsWages, 184_000);
    assert.equal(fetchedW2?.priorYtdFutaWages, 6_500);

    // Approved timesheets for week of 2026-11-02..2026-11-08 (Q4)
    // Elena (W-2): 40h * $50 = $2,000 gross
    for (const day of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
         values ($1, $2, '09:00', '17:00', 0, 'approved', '', 0)`,
        [w2Id, day],
      );
    }
    // Marco (1099): 20h * $40 = $800 gross
    for (const day of ["2026-11-02", "2026-11-03"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
         values ($1, $2, '08:00', '18:00', 0, 'approved', '', 0)`,
        [c1Id, day],
      );
    }
    // Nora (1099): 10h * $40 = $400 gross
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
       values ($1, '2026-11-02', '08:00', '18:00', 0, 'approved', '', 0)`,
      [c2Id],
    );

    // Preview payroll: Elena's SS should be capped to remaining $500 ($184,500 - $184,000) * 6.2% = $31.00
    const preview = await previewPayroll(companyId, "2026-11-02", "2026-11-08", "weekly");
    const elenaStub = preview.stubs.find((s) => s.employeeId === w2Id);
    const marcoStub = preview.stubs.find((s) => s.employeeId === c1Id);
    const noraStub = preview.stubs.find((s) => s.employeeId === c2Id);
    assert.ok(elenaStub && marcoStub && noraStub);

    assert.equal(elenaStub.grossPay, 2000);
    assert.equal(elenaStub.socialSecurity, 31); // Prior YTD $184,000 + $500 remaining -> $31.00
    assert.equal(marcoStub.grossPay, 800);
    assert.equal(marcoStub.withholding, 0);
    assert.equal(marcoStub.netPay, 800);
    assert.equal(marcoStub.workerType, "1099");
    assert.equal(noraStub.grossPay, 400);
    assert.equal(noraStub.withholding, 0);
    assert.equal(noraStub.netPay, 400);

    // Run payroll for Q4
    await runPayrollForCompany({
      companyId,
      start: "2026-11-02",
      end: "2026-11-08",
      frequency: "weekly",
      actorSub: "user:test",
      actorEmail: "test@example.com",
    });

    // Check W-2 CSV includes Elena's prior YTD ($200,500 + $2,000 = $202,500) and EXCLUDES Marco & Nora
    const w2Csv = await yearEndSummaryCsv(companyId, "2026");
    assert.match(w2Csv, /Elena Vance/);
    assert.match(w2Csv, /202500.00/);
    assert.doesNotMatch(w2Csv, /Marco Silva/);
    assert.doesNotMatch(w2Csv, /Nora Chen/);

    // Check W-2 checklist excludes 1099 contractors
    const checklist = await w2ReadinessChecklist(companyId, "2026");
    assert.equal(checklist.some((r) => r.employeeId === w2Id), true);
    assert.equal(checklist.some((r) => r.employeeId === c1Id), false);
    assert.equal(checklist.some((r) => r.employeeId === c2Id), false);

    // Check employeeRecord W-2 summary includes prior YTD
    const record = await employeeRecord(companyId, w2Id, "Test Co", 2026);
    assert.ok(record);
    assert.equal(record.w2.wages, 202_500);

    // Check 1099-NEC summary flags Marco ($800 >= $600) and not Nora ($400 < $600)
    const contractors = await contractor1099Summary(companyId, 2026);
    assert.equal(contractors.length, 2);
    const marcoRow = contractors.find((c) => c.employeeId === c1Id);
    const noraRow = contractors.find((c) => c.employeeId === c2Id);
    assert.equal(marcoRow?.totalPaid, 800);
    assert.equal(marcoRow?.requires1099Nec, true);
    assert.equal(noraRow?.totalPaid, 400);
    assert.equal(noraRow?.requires1099Nec, false);

    const necCsv = await contractor1099SummaryCsv(companyId, 2026);
    assert.match(necCsv, /Marco Silva/);
    assert.match(necCsv, /800.00,yes/);
    assert.match(necCsv, /Nora Chen/);
    assert.match(necCsv, /400.00,no/);
    assert.doesNotMatch(necCsv, /Elena Vance/);

    // Check Form 941 Q4 worksheet:
    // Only 1 W-2 employee (Elena), $2,000 Q4 wages, $500 taxable SS (capped at $184,500),
    // $2,000 taxable Medicare, $2,000 Additional Medicare (since prior YTD $200,500 > $200,000)
    const f941 = await calculateForm941(companyId, 2026, 4);
    assert.equal(f941.employeeCount, 1);
    assert.equal(f941.wagesTipsOtherComp, 2000);
    assert.equal(f941.taxableSocialSecurityWages, 500);
    assert.equal(f941.socialSecurityTax, 62); // 500 * 0.124
    assert.equal(f941.taxableMedicareWages, 2000);
    assert.equal(f941.medicareTax, 58); // 2000 * 0.029
    assert.equal(f941.additionalMedicareWages, 2000);
    assert.equal(f941.additionalMedicareTax, 18); // 2000 * 0.009
    assert.equal(f941.totalSocialSecurityAndMedicareTaxes, 138);
    assert.equal(f941.totalTaxLiability, Number((f941.federalIncomeTaxWithheld + 138).toFixed(2)));

    const f941Csv = await form941Csv(companyId, 2026, 4);
    assert.match(f941Csv, /Form 941 Quarterly Tax Summary Worksheet/);
    assert.match(f941Csv, /184,500/);

    // Check Form 940 annual worksheet:
    // Only 1 W-2 employee (Elena): prior FUTA $6,500 + Blossom $2,000 -> total FUTA taxable $7,000,
    // Blossom-period FUTA taxable = $500 ($3.00 tax), full-year net FUTA = $42.00
    const f940 = await calculateForm940(companyId, 2026);
    assert.equal(f940.employeeCount, 1);
    assert.equal(f940.totalFutaTaxableWages, 7000);
    assert.equal(f940.netFutaTax, 42);
    assert.equal(f940.blossomPeriodFutaTaxableWages, 500);
    assert.equal(f940.blossomPeriodFutaTax, 3);

    const f940Csv = await form940Csv(companyId, 2026);
    assert.match(f940Csv, /Form 940 Annual FUTA Tax Summary Worksheet/);
    assert.match(f940Csv, /Elena Vance/);
    assert.doesNotMatch(f940Csv, /Marco Silva/);
  });
});
