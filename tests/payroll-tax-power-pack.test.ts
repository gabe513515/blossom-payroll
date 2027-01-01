import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as cronTaxReminders } from "../src/app/api/cron/tax-reminders/route";
import { GET as getMyTaxForms } from "../src/app/api/my-pay/tax-forms/route";
import { GET as getMyTaxFormPdf } from "../src/app/api/my-pay/tax-forms/[year]/pdf/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import {
  calculateSupplementalFederalWithholding,
  previewOffCyclePayroll,
  runOffCyclePayroll,
} from "../src/lib/off-cycle";
import { previewPayroll } from "../src/lib/payroll-data";
import { buildLaborCostBreakdown, buildLaborCostCsv } from "../src/lib/payroll-reports";
import { runPayrollForCompany } from "../src/lib/payroll-run";
import { createSessionCookie } from "../src/lib/session";
import { calculateTipCreditMakeup } from "../src/lib/state-labor";
import { buildTaxDeadlineCalendar, findDeadlinesDueForReminder } from "../src/lib/tax-calendar";
import { dispatchTaxReminders } from "../src/lib/tax-reminders";
import { buildMyTaxFormPdf, getMyTaxVault, maskSsn } from "../src/lib/tax-vault";

async function setupTestCompany(label: string, taxState = "TX") {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const ownerEmail = `owner-${label}-${stamp}@example.com`;
  const { account } = await createPasswordAccount({
    name: `Owner ${label}`,
    email: ownerEmail,
    password: "correct-horse-battery-staple",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const ownerSub = accountSub(account);
  const company = await createCompany(`${label} ${stamp}`, ownerSub, ownerEmail, "self", "restaurant", "weekly");
  await sql(
    "update companies set tax_state = $2, subscription_status = 'active', billing_exempt = true where id = $1",
    [company.id, taxState],
  );
  const dept = (
    await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id])
  )[0];
  assert.ok(dept);
  return { companyId: company.id, departmentId: dept.id, ownerSub, ownerEmail, stamp };
}

async function sessionCookieFor(email: string, name: string) {
  const { account } = await createPasswordAccount({
    name,
    email,
    password: "correct-horse-battery-staple",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: accountSub(account),
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("1. Off-cycle payroll runs (bonus, commission, final paycheck, correction)", () => {
  it("calculates 22% supplemental flat withholding and 37% above $1,000,000", () => {
    const standardBonus = calculateSupplementalFederalWithholding({
      amount: 10_000,
      ytdSupplementalWages: 0,
      taxYear: 2027,
    });
    assert.equal(standardBonus.federal, 2_200);
    assert.equal(standardBonus.amountAt22, 10_000);
    assert.equal(standardBonus.amountAt37, 0);

    // Split across the $1M threshold: $200k at 22% + $300k at 37%
    const megaBonus = calculateSupplementalFederalWithholding({
      amount: 500_000,
      ytdSupplementalWages: 800_000,
      taxYear: 2027,
    });
    assert.equal(megaBonus.amountAt22, 200_000);
    assert.equal(megaBonus.amountAt37, 300_000);
    assert.equal(megaBonus.federal, 200_000 * 0.22 + 300_000 * 0.37);
  });

  it("picks tax year from custom payDate via resolveTaxYear, runs multiple off-cycle types, and creates stubs", async () => {
    const { companyId, departmentId, ownerSub, ownerEmail, stamp } = await setupTestCompany("offcycle", "TX");

    const empRow = await sql<{ id: number }>(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type, prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages)
       values ($1, 'Jordan', 'Cruz', 'Manager', $2, 45, 0, 0, 'weekly', 'staff', 'employee', '432-555-0101', $3, '2026-01-01', 'active', 'TX', false, 'w2', 2026, 184000, 184000)
       returning id`,
      [companyId, departmentId, `jordan-${stamp}@example.com`],
    );
    const empId = empRow[0].id;

    // 2026 pay date -> resolves tax year 2026 ($184,500 SS cap -> only $500 subject to 6.2% = $31.00)
    const preview2026 = await previewOffCyclePayroll({
      companyId,
      kind: "bonus",
      payDate: "2026-12-28",
      withholdingMethod: "flat_22",
      items: [{ employeeId: empId, amount: 2_000, note: "Year-end bonus" }],
    });
    assert.equal(preview2026.taxYear, 2026);
    assert.equal(preview2026.stubs[0].federalWithholding, 440); // 22% of 2,000
    assert.equal(preview2026.stubs[0].socialSecurity, 31); // 6.2% of remaining $500 under 2026 cap

    // 2027 pay date -> resolves tax year 2027 ($192,300 SS cap -> full $2,000 subject to 6.2% = $124.00)
    const run2027 = await runOffCyclePayroll({
      companyId,
      kind: "commission",
      payDate: "2027-01-15",
      withholdingMethod: "flat_22",
      reason: "Q4 sales commission",
      items: [{ employeeId: empId, amount: 2_000, note: "Q4 commission" }],
      actorSub: ownerSub,
      actorEmail: ownerEmail,
    });
    assert.equal(run2027.taxYear, 2027);
    assert.equal(run2027.runKind, "commission");
    assert.equal(run2027.stubs[0].socialSecurity, 124);
    assert.equal(run2027.stubs[0].commissionPay, 2_000);

    // Second off-cycle run on the SAME pay date (correction run with standard withholding) succeeds
    const correctionRun = await runOffCyclePayroll({
      companyId,
      kind: "correction",
      payDate: "2027-01-15",
      withholdingMethod: "standard",
      reason: "Missed shift differential",
      items: [{ employeeId: empId, amount: 500 }],
      actorSub: ownerSub,
      actorEmail: ownerEmail,
    });
    assert.equal(correctionRun.runKind, "correction");
    assert.notEqual(correctionRun.runId, run2027.runId);

    // Final paycheck run clears include_in_final_pay on terminated employee
    await sql("update employees set status = 'terminated', include_in_final_pay = true where id = $1", [empId]);
    const finalRun = await runOffCyclePayroll({
      companyId,
      kind: "final_paycheck",
      payDate: "2027-01-20",
      withholdingMethod: "standard",
      reason: "Final payout",
      items: [{ employeeId: empId, amount: 1_200 }],
      actorSub: ownerSub,
      actorEmail: ownerEmail,
    });
    assert.equal(finalRun.runKind, "final_paycheck");
    const updatedEmp = await sql<{ include_in_final_pay: boolean | number }>(
      "select include_in_final_pay from employees where id = $1",
      [empId],
    );
    assert.equal(Boolean(updatedEmp[0]?.include_in_final_pay), false);
  });
});

describe("2. Tax deadline calendar & idempotent Resend reminders", () => {
  it("builds EFTPS, Form 941, Form 940, W-2/1099-NEC, and state deposit deadlines with banking-day roll", () => {
    const deadlines = buildTaxDeadlineCalendar({
      today: "2027-01-10",
      taxState: "TX",
      depositSchedule: "monthly",
      lookaheadDays: 180,
    });
    const categories = new Set(deadlines.map((d) => d.category));
    assert.equal(categories.has("eftps"), true);
    assert.equal(categories.has("form_941"), true);
    assert.equal(categories.has("form_940"), true);
    assert.equal(categories.has("w2_1099"), true);
    assert.equal(categories.has("state_deposit"), true);

    // Jan 31, 2027 is a Sunday -> rolls to Monday 2027-02-01
    const f940 = deadlines.find((d) => d.category === "form_940");
    assert.ok(f940);
    assert.equal(f940.dueDate, "2027-02-01");

    // 3 days before 2027-02-01 is 2027-01-29
    const nearDeadlines = buildTaxDeadlineCalendar({ today: "2027-01-29", taxState: "TX", lookaheadDays: 30 });
    const due3Days = findDeadlinesDueForReminder(nearDeadlines, 3);
    assert.equal(due3Days.some((d) => d.category === "form_940"), true);
    assert.equal(due3Days.some((d) => d.category === "w2_1099"), true);
  });

  it("protects POST /api/cron/tax-reminders with CRON_SECRET, skips quietly without Resend, and is idempotent when Resend sends", async () => {
    const { companyId } = await setupTestCompany("taxcal", "TX");

    const prevSecret = process.env.CRON_SECRET;
    const prevResend = process.env.RESEND_API_KEY;
    const prevFrom = process.env.MAIL_FROM;
    const origFetch = globalThis.fetch;

    try {
      process.env.CRON_SECRET = "test-cron-secret-xyz";
      delete process.env.RESEND_API_KEY;

      // Unauthorized -> 401
      const unauth = await cronTaxReminders(new Request("http://127.0.0.1/api/cron/tax-reminders", { method: "POST" }));
      assert.equal(unauth.status, 401);

      // Authorized without RESEND_API_KEY -> skips quietly
      const skippedRes = await cronTaxReminders(
        new Request("http://127.0.0.1/api/cron/tax-reminders?today=2027-01-29", {
          method: "POST",
          headers: { authorization: "Bearer test-cron-secret-xyz" },
        }),
      );
      assert.equal(skippedRes.status, 200);
      const skippedBody = (await skippedRes.json()) as { resendConfigured: boolean; sent: number; skippedNotConfigured: number };
      assert.equal(skippedBody.resendConfigured, false);
      assert.equal(skippedBody.sent, 0);
      assert.equal(skippedBody.skippedNotConfigured > 0, true);

      // With RESEND_API_KEY & mocked fetch -> sends once, then second call is idempotent (0 duplicates)
      process.env.RESEND_API_KEY = "re_test_mock_key";
      process.env.MAIL_FROM = "Blossom Payroll <no-reply@blossompayroll.com>";
      let fetchCount = 0;
      globalThis.fetch = (async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({ id: `email_${fetchCount}` }), { status: 200 });
      }) as typeof fetch;

      const first = await dispatchTaxReminders({ today: "2027-01-29", companyId, leadDays: 3 });
      assert.equal(first.resendConfigured, true);
      assert.equal(first.sent > 0, true);
      const sentFirstRun = first.sent;

      const second = await dispatchTaxReminders({ today: "2027-01-29", companyId, leadDays: 3 });
      assert.equal(second.sent, 0);
      assert.equal(second.skippedAlreadySent, sentFirstRun);
      assert.equal(fetchCount, sentFirstRun);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
      if (prevResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResend;
      if (prevFrom === undefined) delete process.env.MAIL_FROM;
      else process.env.MAIL_FROM = prevFrom;
      globalThis.fetch = origFetch;
    }
  });
});

describe("3. Multi-location, department cost centers, tip reporting & tip-credit makeup", () => {
  it("computes FLSA/TX tip-credit makeup pay and CA no-tip-credit minimum wage compliance", () => {
    // TX server: 20 hours at $2.13/hr ($42.60) + $30 cash + $20 charged = $92.60 vs $7.25 * 20 = $145.00 -> makeup $52.40
    const txShortfall = calculateTipCreditMakeup({
      hours: 20,
      cashWage: 2.13,
      cashTips: 30,
      chargedTips: 20,
      state: "TX",
    });
    assert.equal(txShortfall.applicableMinimumWage, 7.25);
    assert.equal(txShortfall.totalTips, 50);
    assert.equal(txShortfall.tipMakeupPay, 52.4);

    // TX server with plenty of tips ($200) -> $0 makeup pay
    const txCovered = calculateTipCreditMakeup({
      hours: 20,
      cashWage: 2.13,
      cashTips: 100,
      chargedTips: 100,
      state: "TX",
    });
    assert.equal(txCovered.tipMakeupPay, 0);

    // CA server: tip credit disallowed -> direct wage must be $16.50/hr regardless of $300 tips
    const caNoCredit = calculateTipCreditMakeup({
      hours: 10,
      cashWage: 12.0,
      cashTips: 150,
      chargedTips: 150,
      state: "CA",
    });
    assert.equal(caNoCredit.tipCreditAllowed, false);
    assert.equal(caNoCredit.tipMakeupPay, 45); // ($16.50 - $12.00) * 10
  });

  it("flows cash/charged tips, automatic tip-credit makeup, and location/department labor cost breakdown through payroll", async () => {
    const { companyId, departmentId, ownerSub, ownerEmail, stamp } = await setupTestCompany("multiloc", "TX");

    // Set department cost center code
    await sql("update departments set cost_center_code = 'CC-FOH' where id = $1", [departmentId]);

    // Create two work locations
    const loc1 = (
      await sql<{ id: number }>(
        `insert into company_worksites (company_id, name, address, latitude, longitude, radius_meters, timezone, is_primary, location_code, state_code)
         values ($1, 'Midland West', '100 W Wall St', 31.997, -102.077, 150, 'America/Chicago', true, 'LOC-MW', 'TX')
         returning id`,
        [companyId],
      )
    )[0];

    // Tipped server at Midland West: $2.13/hr, is_tipped = true
    const server = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, worksite_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type, tip_credit, is_tipped, tipped_wage)
         values ($1, 'Sam', 'Rivera', 'Server', $2, $3, 2.13, 0, 0, 'weekly', 'staff', 'employee', '432-555-0144', $4, '2026-01-01', 'active', 'TX', false, 'w2', true, true, 2.13)
         returning id`,
        [companyId, departmentId, loc1.id, `sam-${stamp}@example.com`],
      )
    )[0];

    // 10 approved hours with $10 cash tips + $10 charged tips = $20 tips
    // Direct wages: 10 * $2.13 = $21.30; Total with tips = $41.30; Required min = $72.50 -> Makeup = $31.20
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips, cash_tips, charged_tips, worksite_id, department_id)
       values ($1, '2026-11-02', '09:00', '19:00', 0, 'approved', '', 20, 10, 10, $2, $3)`,
      [server.id, loc1.id, departmentId],
    );

    const preview = await previewPayroll(companyId, "2026-11-02", "2026-11-08", "weekly");
    assert.equal(preview.stubs.length, 1);
    assert.equal(preview.stubs[0].cashTips, 10);
    assert.equal(preview.stubs[0].chargedTips, 10);
    assert.equal(preview.stubs[0].tipMakeupPay, 31.2);

    const run = await runPayrollForCompany({
      companyId,
      start: "2026-11-02",
      end: "2026-11-08",
      frequency: "weekly",
      actorSub: ownerSub,
      actorEmail: ownerEmail,
    });
    assert.ok(run.runId > 0);

    const breakdown = buildLaborCostBreakdown([
      {
        employeeId: server.id,
        employeeName: "Sam Rivera",
        department: "Front of House",
        costCenterCode: "CC-FOH",
        location: "Midland West",
        locationCode: "LOC-MW",
        workerType: "w2",
        regularHours: 10,
        overtimeHours: 0,
        hourlyRate: 2.13,
        grossPay: preview.stubs[0].grossPay,
        federalTax: preview.stubs[0].federalWithholding ?? 0,
        stateTax: preview.stubs[0].stateWithholding ?? 0,
        socialSecurity: preview.stubs[0].socialSecurity ?? 0,
        medicare: preview.stubs[0].medicare ?? 0,
        netPay: preview.stubs[0].netPay,
        cashTips: 10,
        chargedTips: 10,
        tipMakeupPay: 31.2,
      },
    ]);
    assert.equal(breakdown.byLocation.length, 1);
    assert.equal(breakdown.byLocation[0].location, "Midland West");
    assert.equal(breakdown.byLocation[0].tipMakeupPay, 31.2);
    assert.equal(breakdown.byDepartment[0].costCenterCode, "CC-FOH");
    const csv = buildLaborCostCsv([
      {
        employeeId: server.id,
        employeeName: "Sam Rivera",
        department: "Front of House",
        costCenterCode: "CC-FOH",
        location: "Midland West",
        locationCode: "LOC-MW",
        workerType: "w2",
        regularHours: 10,
        overtimeHours: 0,
        hourlyRate: 2.13,
        grossPay: preview.stubs[0].grossPay,
        federalTax: 0,
        stateTax: 0,
        socialSecurity: 4.5,
        medicare: 1.05,
        netPay: 66.95,
        cashTips: 10,
        chargedTips: 10,
        tipMakeupPay: 31.2,
      },
    ]);
    assert.match(csv, /Midland West/);
    assert.match(csv, /CC-FOH/);
  });
});

describe("4. W-2 / 1099-NEC Vault in My Pay (masked SSN & strict self-only isolation)", () => {
  it("masks SSN strictly as ***-**-1234", () => {
    assert.equal(maskSsn("123-45-6789"), "***-**-6789");
    assert.equal(maskSsn("4321"), "***-**-4321");
    assert.equal(maskSsn(""), "***-**-****");
  });

  it("shows employees/contractors only their own tax summaries & printable PDFs and blocks cross-employee access", async () => {
    const { companyId, departmentId, ownerSub, ownerEmail, stamp } = await setupTestCompany("vault", "TX");

    const empAEmail = `emp-a-${stamp}@example.com`;
    const empBEmail = `emp-b-${stamp}@example.com`;

    const empA = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type, ssn_last4)
         values ($1, 'Alice', 'Vega', 'Cook', $2, 25, 0, 0, 'weekly', 'staff', 'employee', '432-555-0201', $3, '2026-01-01', 'active', 'TX', false, 'w2', '6789')
         returning id`,
        [companyId, departmentId, empAEmail],
      )
    )[0];

    const empB = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, tax_state, flat_withholding_override, worker_type, ssn_last4)
         values ($1, 'Bob', 'Diaz', 'Consultant', $2, 50, 0, 0, 'weekly', 'staff', 'employee', '432-555-0202', $3, '2026-01-01', 'active', 'TX', false, '1099', '1234')
         returning id`,
        [companyId, departmentId, empBEmail],
      )
    )[0];

    await runOffCyclePayroll({
      companyId,
      kind: "bonus",
      payDate: "2027-02-01",
      withholdingMethod: "flat_22",
      reason: "Performance bonus",
      items: [
        { employeeId: empA.id, amount: 1_500 },
        { employeeId: empB.id, amount: 900 },
      ],
      actorSub: ownerSub,
      actorEmail: ownerEmail,
    });

    // Verify Alice's W-2 vault & PDF
    const vaultA = await getMyTaxVault(companyId, empA.id);
    assert.ok(vaultA);
    assert.equal(vaultA.formType, "W-2");
    assert.equal(vaultA.maskedSsn, "***-**-6789");
    assert.equal(vaultA.years[0].year, 2027);
    assert.equal(vaultA.years[0].wages, 1_500);

    const pdfA = await buildMyTaxFormPdf(companyId, empA.id, 2027);
    assert.ok(pdfA);
    assert.equal(pdfA.filename, "w-2-2027.pdf");
    assert.equal(pdfA.pdf.subarray(0, 5).toString("utf8"), "%PDF-");

    // Verify Bob's 1099-NEC vault & PDF
    const vaultB = await getMyTaxVault(companyId, empB.id);
    assert.ok(vaultB);
    assert.equal(vaultB.formType, "1099-NEC");
    assert.equal(vaultB.maskedSsn, "***-**-1234");
    assert.equal(vaultB.years[0].meets1099Threshold, true);

    const pdfB = await buildMyTaxFormPdf(companyId, empB.id, 2027);
    assert.ok(pdfB);
    assert.equal(pdfB.filename, "1099-nec-2027.pdf");

    // Strict HTTP isolation: Alice can access her own vault & PDF, but gets 403 for Bob's employeeId
    const cookieA = await sessionCookieFor(empAEmail, "Alice Vega");
    const ownVaultRes = await getMyTaxForms(
      new Request("http://127.0.0.1/api/my-pay/tax-forms", { headers: { cookie: cookieA } }),
    );
    assert.equal(ownVaultRes.status, 200);
    const ownBody = (await ownVaultRes.json()) as { maskedSsn: string; formType: string };
    assert.equal(ownBody.maskedSsn, "***-**-6789");
    assert.equal(ownBody.formType, "W-2");

    const forbiddenVault = await getMyTaxForms(
      new Request(`http://127.0.0.1/api/my-pay/tax-forms?employeeId=${empB.id}`, { headers: { cookie: cookieA } }),
    );
    assert.equal(forbiddenVault.status, 403);

    const ownPdfRes = await getMyTaxFormPdf(
      new Request("http://127.0.0.1/api/my-pay/tax-forms/2027/pdf", { headers: { cookie: cookieA } }),
      { params: Promise.resolve({ year: "2027" }) },
    );
    assert.equal(ownPdfRes.status, 200);
    assert.equal(ownPdfRes.headers.get("content-type"), "application/pdf");

    const forbiddenPdf = await getMyTaxFormPdf(
      new Request(`http://127.0.0.1/api/my-pay/tax-forms/2027/pdf?employeeId=${empB.id}`, { headers: { cookie: cookieA } }),
      { params: Promise.resolve({ year: "2027" }) },
    );
    assert.equal(forbiddenPdf.status, 403);
  });
});
