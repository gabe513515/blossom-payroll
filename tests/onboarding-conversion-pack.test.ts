import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { decryptSecret, encryptSecret } from "../src/lib/crypto-secret";
import { sql } from "../src/lib/db";
import { buildFirstPayrollSetupChecklist, loadFirstPayrollSetupChecklist } from "../src/lib/employer-onboarding";
import {
  achUploadCutoff,
  buildPayrollCompletionGuide,
} from "../src/lib/payroll-completion-guide";
import {
  COMPARE_MAX_HEADCOUNT,
  COMPARE_MIN_HEADCOUNT,
  clampCompareHeadcount,
  compareHeadcountPricing,
} from "../src/lib/pricing-comparison";
import {
  clampInviteDays,
  createSelfOnboardingInvite,
  hashSelfOnboardingToken,
  listSelfOnboardingInvites,
  revokeSelfOnboardingInvite,
  selfOnboardingInviteStatus,
  selfOnboardingState,
  submitSelfOnboarding,
  validateSelfOnboardingSubmission,
} from "../src/lib/self-onboarding";
import { createSessionCookie } from "../src/lib/session";
import { GET as inviteList, POST as inviteCreate } from "../src/app/api/self-onboarding-invites/route";
import { GET as selfGet, POST as selfPost } from "../src/app/api/self-onboarding/[token]/route";
import { GET as guideGet } from "../src/app/api/payroll/runs/[id]/completion-guide/route";

const realFetch = globalThis.fetch;
const previousResend = process.env.RESEND_API_KEY;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (previousResend == null) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = previousResend;
});

async function setupCompany(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Pack Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(label + " Co", accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      name: "Pack Owner",
      email,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email, sub: accountSub(account) };
}

async function addEmployee(companyId: number, first: string, last: string) {
  const department = (
    await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId])
  )[0];
  const email = first.toLowerCase() + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const inserted = await sql<{ id: number }>(
    "insert into employees " +
      "(company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status) " +
      "values ($1, $2, $3, 'Associate', $4, 15, 0.18, 0, 'weekly', 'staff', 'employee', '', $5, '2026-12-01', 'active') returning id",
    [companyId, first, last, department.id, email],
  );
  return { id: inserted[0].id, email };
}

function validSubmission(overrides: Record<string, unknown> = {}) {
  return {
    legalFirstName: "Maria",
    legalLastName: "Lopez",
    phone: "432-555-0199",
    addressLine1: "100 Main St",
    addressLine2: "Apt 2",
    city: "Midland",
    state: "tx",
    postalCode: "79701",
    emergencyName: "Jose Lopez",
    emergencyPhone: "432-555-0101",
    emergencyRelation: "Brother",
    w4FilingStatus: "married",
    w4MultipleJobs: false,
    w4DependentsAmount: "2000",
    w4OtherIncome: "",
    w4Deductions: "",
    w4ExtraWithholding: "25",
    w4Exempt: false,
    i9OtherLastNames: "",
    dateOfBirth: "1995-04-12",
    citizenship: "us_citizen",
    ssnLast4: "6789",
    i9Attested: true,
    i9Signature: "Maria Lopez",
    bankName: "Example Bank",
    bankRouting: "021000021",
    bankAccount: "123456789",
    bankAccountType: "checking",
    achAuthorized: true,
    ...overrides,
  };
}

function tokenFromUrl(url: string): string {
  return decodeURIComponent(url.split("/onboarding/")[1] ?? "");
}

describe("guided first-payroll setup checklist", () => {
  it("lists the five setup steps with links and live progress", () => {
    const empty = buildFirstPayrollSetupChecklist({
      hasCompanyEin: false,
      hasBankSetup: false,
      employeeCount: 0,
      shiftCount: 0,
      payRunCount: 0,
    });
    assert.deepEqual(
      empty.steps.map((step) => step.key),
      ["company_ein", "bank_setup", "first_employee", "first_schedule", "first_payroll"],
    );
    assert.equal(empty.completed, 0);
    assert.equal(empty.total, 5);
    assert.equal(empty.percent, 0);
    assert.equal(empty.nextStep?.key, "company_ein");
    for (const step of empty.steps) {
      assert.ok(step.href.startsWith("/"), step.key + " needs a one-click link");
      assert.ok(step.cta.length > 0);
    }

    const partial = buildFirstPayrollSetupChecklist({
      hasCompanyEin: true,
      hasBankSetup: true,
      employeeCount: 3,
      shiftCount: 0,
      payRunCount: 0,
    });
    assert.equal(partial.completed, 3);
    assert.equal(partial.percent, 60);
    assert.equal(partial.nextStep?.key, "first_schedule");

    const done = buildFirstPayrollSetupChecklist({
      hasCompanyEin: true,
      hasBankSetup: true,
      employeeCount: 1,
      shiftCount: 2,
      payRunCount: 1,
    });
    assert.equal(done.allComplete, true);
    assert.equal(done.percent, 100);
    assert.equal(done.nextStep, null);
  });

  it("loads live completion from the company data", async () => {
    const owner = await setupCompany("setup-live");
    const before = await loadFirstPayrollSetupChecklist(owner.companyId);
    assert.equal(before.steps.find((s) => s.key === "first_employee")?.done, false);
    assert.equal(before.steps.find((s) => s.key === "first_payroll")?.done, false);

    await sql("update companies set ein = $1, ach_bank_routing = $2 where id = $3", [
      encryptSecret("12-3456789"),
      encryptSecret("021000021"),
      owner.companyId,
    ]);
    const employee = await addEmployee(owner.companyId, "Live", "Hire");
    await sql(
      "insert into shifts (employee_id, department_id, shift_date, start_time, end_time) select $1, department_id, '2026-12-15', '09:00', '17:00' from employees where id = $1",
      [employee.id],
    );
    await sql(
      "insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency) values ($1, '2026-12-14', '2026-12-20', 'processed', 100, 90, 'weekly')",
      [owner.companyId],
    );
    const after = await loadFirstPayrollSetupChecklist(owner.companyId);
    assert.equal(after.completed, 5, JSON.stringify(after.steps));
    assert.equal(after.allComplete, true);
  });
});

describe("pricing and savings calculator", () => {
  it("clamps headcount to 1 through 250", () => {
    assert.equal(COMPARE_MIN_HEADCOUNT, 1);
    assert.equal(COMPARE_MAX_HEADCOUNT, 250);
    assert.equal(clampCompareHeadcount(0), 1);
    assert.equal(clampCompareHeadcount(-4), 1);
    assert.equal(clampCompareHeadcount(999), 250);
    assert.equal(clampCompareHeadcount("abc"), 1);
    assert.equal(clampCompareHeadcount("42"), 42);
  });

  it("uses Blossom's flat prices and computes monthly and annual savings", () => {
    assert.equal(compareHeadcountPricing(15).blossomMonthly, 49);
    assert.equal(compareHeadcountPricing(16).blossomMonthly, 99);
    assert.equal(compareHeadcountPricing(50).blossomMonthly, 99);
    assert.equal(compareHeadcountPricing(51).blossomMonthly, 199);
    assert.equal(compareHeadcountPricing(250).blossomMonthly, 199);

    const result = compareHeadcountPricing(25);
    assert.equal(result.blossomAnnual, 99 * 12);
    assert.equal(result.blossomFirstYear, 99 * 11);
    assert.ok(result.providers.length >= 1);
    for (const provider of result.providers) {
      assert.match(provider.label, /^Typical per-employee payroll/);
      assert.equal(provider.annual, provider.monthly * 12);
      assert.equal(provider.monthlySavings, Math.round((provider.monthly - result.blossomMonthly) * 100) / 100);
      assert.equal(provider.annualSavings, Math.round((provider.annual - result.blossomAnnual) * 100) / 100);
    }
    assert.equal(result.bestMonthlySavings, Math.max(...result.providers.map((p) => p.monthlySavings)));
  });

  it("never names a competitor brand in the comparison", async () => {
    const files = ["src/lib/pricing-comparison.ts", "src/components/PricingSavingsCompare.tsx"];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      assert.doesNotMatch(text, /QuickBooks|\bADP\b|Gusto|Paychex/);
    }
  });
});

describe("self-service bank and tax guide", () => {
  it("computes the bank upload cutoff two banking days before payday", () => {
    // Friday 2026-12-25 is a bank holiday; payday Monday 2026-12-28 -> cutoff Wednesday 2026-12-23.
    assert.equal(achUploadCutoff("2026-12-28"), "2026-12-23");
    // Payday Friday 2027-01-08 -> cutoff Wednesday 2027-01-06.
    assert.equal(achUploadCutoff("2027-01-08"), "2027-01-06");
  });

  it("builds three steps with the EFTPS amount and due date", () => {
    const guide = buildPayrollCompletionGuide({
      runId: 42,
      periodEnd: "2027-01-03",
      payDate: "2027-01-08",
      status: "processed",
      bankConfigured: true,
      federalDepositAmount: 1234.567,
      stateWithholding: 80,
      stateUnemployment: 20,
    });
    assert.equal(guide.steps.length, 3);
    assert.deepEqual(guide.steps.map((s) => s.number), [1, 2, 3]);
    assert.equal(guide.achDownloadUrl, "/api/payroll/runs/42/nacha");
    assert.equal(guide.federalDepositAmount, 1234.57);
    assert.equal(guide.stateDepositAmount, 100);
    assert.match(guide.federalDueDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(guide.federalDueDate > guide.payDate);
    assert.match(guide.steps[2].detail, /EFTPS/);
    assert.match(guide.steps[2].detail, /\$1,234\.57/);
    assert.match(guide.steps[2].detail, /state tax deposit/);
    assert.match(guide.steps[2].detail, /CPA/);
    assert.match(guide.steps[1].detail, /upload/i);
  });

  it("points step 1 to bank setup when company bank details are missing", () => {
    const guide = buildPayrollCompletionGuide({
      runId: 7,
      periodEnd: "2027-01-03",
      payDate: "2027-01-08",
      status: "paid",
      bankConfigured: false,
      federalDepositAmount: 0,
      stateWithholding: 0,
      stateUnemployment: null,
    });
    assert.equal(guide.bankConfigured, false);
    assert.match(guide.steps[0].detail, /bank/i);
    assert.equal(guide.bankSetupHref, "/payroll#ach-settings");
  });

  it("serves the guide for a completed run and hides other companies' runs", async () => {
    const owner = await setupCompany("guide-owner");
    const other = await setupCompany("guide-other");
    const employee = await addEmployee(owner.companyId, "Guide", "Worker");
    const run = (
      await sql<{ id: number }>(
        "insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency) values ($1, '2026-12-14', '2026-12-20', 'processed', 260, 215, 'weekly') returning id",
        [owner.companyId],
      )
    )[0];
    await sql(
      "insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, federal_withholding, social_security, medicare, state_withholding) values ($1, $2, 10, 0, 20, 200, 0, 0, 200, 40, 160, 20, 12.4, 2.9, 0)",
      [run.id, employee.id],
    );
    const ok = await guideGet(new Request("http://127.0.0.1/api/payroll/runs/" + run.id + "/completion-guide", { headers: { cookie: owner.cookie } }), {
      params: Promise.resolve({ id: String(run.id) }),
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { guide: { runId: number; steps: unknown[]; bankConfigured: boolean; federalDepositAmount: number } };
    assert.equal(body.guide.runId, run.id);
    assert.equal(body.guide.steps.length, 3);
    assert.equal(body.guide.bankConfigured, false);
    assert.ok(body.guide.federalDepositAmount > 0);

    await sql("update pay_runs set pay_date = '2027-01-04' where id = $1", [run.id]);
    const customDate = await guideGet(new Request("http://127.0.0.1/api/payroll/runs/" + run.id + "/completion-guide", { headers: { cookie: owner.cookie } }), {
      params: Promise.resolve({ id: String(run.id) }),
    });
    assert.equal(customDate.status, 200);
    const customBody = (await customDate.json()) as { guide: { payDate: string; achCutoffDate: string } };
    assert.equal(customBody.guide.payDate, "2027-01-04");
    assert.equal(customBody.guide.achCutoffDate, achUploadCutoff("2027-01-04"));

    const foreign = await guideGet(new Request("http://127.0.0.1/api/payroll/runs/" + run.id + "/completion-guide", { headers: { cookie: other.cookie } }), {
      params: Promise.resolve({ id: String(run.id) }),
    });
    assert.equal(foreign.status, 404);

    const previousAppId = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "onboarding-pack-test";
    let anon: Response;
    try {
      anon = await guideGet(new Request("http://127.0.0.1/api/payroll/runs/" + run.id + "/completion-guide"), {
        params: Promise.resolve({ id: String(run.id) }),
      });
    } finally {
      if (previousAppId == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousAppId;
    }
    assert.equal(anon.status, 401);
  });
});

describe("employee self-onboarding portal", () => {
  it("hashes tokens, clamps expiry days, and derives invite status", () => {
    assert.notEqual(hashSelfOnboardingToken("abc"), "abc");
    assert.equal(hashSelfOnboardingToken("abc"), hashSelfOnboardingToken("abc"));
    assert.equal(clampInviteDays(undefined), 7);
    assert.equal(clampInviteDays(0), 1);
    assert.equal(clampInviteDays(90), 30);
    const future = new Date(Date.now() + 86400000).toISOString();
    const past = new Date(Date.now() - 86400000).toISOString();
    assert.equal(selfOnboardingInviteStatus({ usedAt: null, revokedAt: null, expiresAt: future }), "pending");
    assert.equal(selfOnboardingInviteStatus({ usedAt: null, revokedAt: null, expiresAt: past }), "expired");
    assert.equal(selfOnboardingInviteStatus({ usedAt: future, revokedAt: null, expiresAt: future }), "completed");
    assert.equal(selfOnboardingInviteStatus({ usedAt: null, revokedAt: future, expiresAt: future }), "revoked");
  });

  it("validates submissions and rejects bad bank or missing attestation", () => {
    const ok = validateSelfOnboardingSubmission(validSubmission());
    assert.equal(ok.state, "TX");
    assert.equal(ok.bankSubmitted, true);
    assert.equal(ok.w4DependentsAmount, 2000);
    assert.throws(() => validateSelfOnboardingSubmission(validSubmission({ bankRouting: "123456789" })), /Routing number/);
    assert.throws(() => validateSelfOnboardingSubmission(validSubmission({ achAuthorized: false })), /ACH authorization/);
    assert.throws(() => validateSelfOnboardingSubmission(validSubmission({ i9Attested: false })), /I-9 attestation/);
    assert.throws(() => validateSelfOnboardingSubmission(validSubmission({ postalCode: "ABC" })), /ZIP/);
    const noBank = validateSelfOnboardingSubmission(
      validSubmission({ bankName: "", bankRouting: "", bankAccount: "", achAuthorized: false }),
    );
    assert.equal(noBank.bankSubmitted, false);
  });

  it("creates a hashed, expiring invite, saves encrypted details once, and audits it", async () => {
    const owner = await setupCompany("self-onboard");
    const employee = await addEmployee(owner.companyId, "Maria", "Lopez");
    const created = await createSelfOnboardingInvite({
      companyId: owner.companyId,
      employeeId: employee.id,
      actorSub: owner.sub,
      actorEmail: owner.email,
    });
    const token = tokenFromUrl(created.onboardingUrl);
    assert.ok(token.length >= 20);
    assert.equal(created.onboardingPath, "/onboarding/" + token);
    assert.equal(created.invite.status, "pending");
    assert.equal(created.emailStatus, "not_requested");

    const stored = await sql<{ token_hash: string }>("select token_hash from employee_self_onboarding_invites where id = $1", [created.invite.id]);
    assert.equal(stored[0].token_hash, hashSelfOnboardingToken(token));
    assert.notEqual(stored[0].token_hash, token);

    const state = await selfOnboardingState(token);
    assert.equal(state?.status, "pending");
    assert.equal(state?.firstName, "Maria");

    const result = await submitSelfOnboarding(token, validSubmission(), { clientIp: "203.0.113.9" });
    assert.equal(result.ok, true);
    assert.equal(result.directDepositSaved, true);

    const saved = (
      await sql<{ first_name: string; last_name: string; bank_routing: string; bank_account: string; bank_last4: string }>(
        "select first_name, last_name, bank_routing, bank_account, bank_last4 from employees where id = $1",
        [employee.id],
      )
    )[0];
    assert.equal(saved.first_name, "Maria");
    assert.equal(saved.last_name, "Lopez");
    assert.ok(saved.bank_routing.startsWith("enc:v1:"), "routing must be encrypted");
    assert.ok(saved.bank_account.startsWith("enc:v1:"), "account must be encrypted");
    assert.equal(decryptSecret(saved.bank_routing), "021000021");
    assert.equal(decryptSecret(saved.bank_account), "123456789");
    assert.equal(saved.bank_last4, "6789");

    const record = (
      await sql<{
        address_line1: string;
        emergency_name: string;
        w4_filing_status: string;
        w4_extra_withholding: string | number;
        i9_citizenship: string;
        i9_status: string;
        bank_account_last4: string;
      }>(
        "select address_line1, emergency_name, w4_filing_status, w4_extra_withholding, i9_citizenship, i9_status, bank_account_last4 from employee_onboarding where employee_id = $1",
        [employee.id],
      )
    )[0];
    assert.equal(record.address_line1, "100 Main St");
    assert.equal(record.emergency_name, "Jose Lopez");
    assert.equal(record.w4_filing_status, "married");
    assert.equal(Number(record.w4_extra_withholding), 25);
    assert.equal(record.i9_citizenship, "us_citizen");
    assert.equal(record.i9_status, "section_1_complete");
    assert.equal(record.bank_account_last4, "6789");

    const audit = await sql<{ action: string }>(
      "select action from audit_log where company_id = $1 and action in ('employee.self_onboarding_invite_created', 'employee.self_onboarding_submitted')",
      [owner.companyId],
    );
    assert.equal(audit.some((row) => row.action === "employee.self_onboarding_invite_created"), true);
    assert.equal(audit.some((row) => row.action === "employee.self_onboarding_submitted"), true);

    await assert.rejects(() => submitSelfOnboarding(token, validSubmission()), /already used/);
    assert.equal((await selfOnboardingState(token))?.status, "completed");
  });

  it("replaces earlier links, rejects expired and revoked links, and stays inside the company", async () => {
    const owner = await setupCompany("self-replace");
    const other = await setupCompany("self-other");
    const employee = await addEmployee(owner.companyId, "Sam", "Reed");
    const first = await createSelfOnboardingInvite({ companyId: owner.companyId, employeeId: employee.id, actorSub: owner.sub, actorEmail: owner.email });
    const second = await createSelfOnboardingInvite({ companyId: owner.companyId, employeeId: employee.id, actorSub: owner.sub, actorEmail: owner.email, expiresInDays: 3 });
    const firstToken = tokenFromUrl(first.onboardingUrl);
    const secondToken = tokenFromUrl(second.onboardingUrl);
    assert.equal((await selfOnboardingState(firstToken))?.status, "revoked");
    await assert.rejects(() => submitSelfOnboarding(firstToken, validSubmission()), /replaced or revoked/);

    await sql("update employee_self_onboarding_invites set expires_at = '2020-01-01 00:00:00' where id = $1", [second.invite.id]);
    assert.equal((await selfOnboardingState(secondToken))?.status, "expired");
    await assert.rejects(() => submitSelfOnboarding(secondToken, validSubmission()), /expired/);

    const third = await createSelfOnboardingInvite({ companyId: owner.companyId, employeeId: employee.id, actorSub: owner.sub, actorEmail: owner.email });
    await revokeSelfOnboardingInvite({ companyId: other.companyId, inviteId: third.invite.id, actorSub: other.sub, actorEmail: other.email }).then(
      () => assert.fail("another company must not revoke this invite"),
      (error: unknown) => assert.match(String((error as Error).message), /no longer active/),
    );
    await revokeSelfOnboardingInvite({ companyId: owner.companyId, inviteId: third.invite.id, actorSub: owner.sub, actorEmail: owner.email });
    assert.equal((await selfOnboardingState(tokenFromUrl(third.onboardingUrl)))?.status, "revoked");
    const invites = await listSelfOnboardingInvites(other.companyId);
    assert.equal(invites.length, 0);

    await assert.rejects(
      () => createSelfOnboardingInvite({ companyId: other.companyId, employeeId: employee.id, actorSub: other.sub, actorEmail: other.email }),
      /not found/,
    );
    assert.equal(await selfOnboardingState("short"), null);
  });

  it("optionally emails the link through Resend", async () => {
    const owner = await setupCompany("self-email");
    const employee = await addEmployee(owner.companyId, "Email", "Hire");
    process.env.RESEND_API_KEY = "re_test_key";
    const calls: Array<{ to: unknown }> = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { to?: unknown };
      calls.push({ to: body.to });
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const created = await createSelfOnboardingInvite({
      companyId: owner.companyId,
      employeeId: employee.id,
      email: "newhire@example.com",
      sendEmail: true,
      actorSub: owner.sub,
      actorEmail: owner.email,
    });
    assert.equal(created.emailStatus, "sent");
    assert.equal(calls.length, 1);
    const row = (await sql<{ emailed_at: string | null }>("select emailed_at::text as emailed_at from employee_self_onboarding_invites where id = $1", [created.invite.id]))[0];
    assert.ok(row.emailed_at);
  });

  it("exposes public token routes and protects manager invite routes", async () => {
    const owner = await setupCompany("self-routes");
    const employee = await addEmployee(owner.companyId, "Route", "Hire");

    const previousAppId = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "onboarding-pack-test";
    let denied: Response;
    try {
      denied = await inviteCreate(
        new Request("http://127.0.0.1/api/self-onboarding-invites", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ employeeId: employee.id }),
        }),
      );
    } finally {
      if (previousAppId == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousAppId;
    }
    assert.equal(denied.status, 401);

    const created = await inviteCreate(
      new Request("http://127.0.0.1/api/self-onboarding-invites", {
        method: "POST",
        headers: { cookie: owner.cookie, "content-type": "application/json" },
        body: JSON.stringify({ employeeId: employee.id, sendEmail: false }),
      }),
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { onboardingUrl: string };
    const token = tokenFromUrl(createdBody.onboardingUrl);

    const list = await inviteList(new Request("http://127.0.0.1/api/self-onboarding-invites", { headers: { cookie: owner.cookie } }));
    assert.equal(list.status, 200);
    const listBody = (await list.json()) as { invites: Array<{ employeeId: number }> };
    assert.equal(listBody.invites.some((invite) => invite.employeeId === employee.id), true);

    const view = await selfGet(new Request("http://127.0.0.1/api/self-onboarding/" + token), { params: Promise.resolve({ token }) });
    assert.equal(view.status, 200);
    const viewBody = (await view.json()) as { kind: string; status: string };
    assert.equal(viewBody.kind, "self_onboarding");
    assert.equal(viewBody.status, "pending");

    const submit = await selfPost(
      new Request("http://127.0.0.1/api/self-onboarding/" + token, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validSubmission()),
      }),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(submit.status, 200);

    const again = await selfPost(
      new Request("http://127.0.0.1/api/self-onboarding/" + token, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(validSubmission()),
      }),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(again.status, 410);

    const missing = await selfGet(new Request("http://127.0.0.1/api/self-onboarding/does-not-exist-token-value"), {
      params: Promise.resolve({ token: "does-not-exist-token-value" }),
    });
    assert.equal(missing.status, 404);
  });
});

describe("onboarding pack wiring", () => {
  it("mounts the checklist, invite panel, pricing comparison, and completion guide", async () => {
    const dashboard = await readFile("src/components/HomeDashboard.tsx", "utf8");
    assert.match(dashboard, /firstPayrollSetup/);
    const directory = await readFile("src/app/directory/page.tsx", "utf8");
    assert.match(directory, /SelfOnboardingInvitePanel/);
    const landing = await readFile("src/components/LandingPage.tsx", "utf8");
    assert.match(landing, /PricingSavingsCompare/);
    const payroll = await readFile("src/app/payroll/page.tsx", "utf8");
    assert.match(payroll, /PayrollCompletionGuide/);
    const onboarding = await readFile("src/app/onboarding/[token]/page.tsx", "utf8");
    assert.match(onboarding, /SelfOnboardingForm/);
    const middleware = await readFile("src/middleware.ts", "utf8");
    assert.match(middleware, /\/api\/self-onboarding\//);
    const pricing = await readFile("src/components/PricingSavingsCompare.tsx", "utf8");
    assert.match(pricing, /\/demo/);
    assert.match(pricing, /signup/);
    assert.match(pricing, /type="range"/);
  });
});
