import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { encryptSecret } from "../src/lib/crypto-secret";
import { sql } from "../src/lib/db";
import {
  buildOwnerPayrollReportBundle,
  buildResendPayload,
  maskEmail,
  maskSensitiveNumbers,
  resolveCompanyOwnerEmail,
  sendOwnerPayrollReportsEmail,
} from "../src/lib/owner-payroll-reports-email";
import { runPayrollForCompany } from "../src/lib/payroll-run";
import { createSessionCookie } from "../src/lib/session";
import { POST as emailReports } from "../src/app/api/payroll/runs/[id]/email-reports/route";

const realFetch = globalThis.fetch;
const previousResend = process.env.RESEND_API_KEY;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (previousResend == null) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = previousResend;
});

type Captured = { url: string; body: Record<string, unknown>; auth: string };

function stubResend(status = 200, response: Record<string, unknown> = { id: "email_123" }) {
  const calls: Captured[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      auth: headers.get("authorization") ?? "",
    });
    return new Response(JSON.stringify(response), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

async function setupCompany(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Report Owner",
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
      name: "Report Owner",
      email,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email, sub: accountSub(account) };
}

async function addEmployee(companyId: number, first: string, last: string, bank?: { routing: string; account: string }) {
  const department = (
    await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId])
  )[0];
  const email = first.toLowerCase() + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const inserted = await sql<{ id: number }>(
    "insert into employees " +
      "(company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, bank_routing, bank_account, bank_account_type) " +
      "values ($1, $2, $3, 'Associate', $4, 20, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $5, '2026-12-01', 'active', $6, $7, 'checking') returning id",
    [companyId, first, last, department.id, email, bank ? encryptSecret(bank.routing) : "", bank ? encryptSecret(bank.account) : ""],
  );
  return inserted[0].id;
}

async function addPayRun(companyId: number, employeeIds: number[], status = "processed") {
  const run = (
    await sql<{ id: number }>(
      "insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency) " +
        "values ($1, '2026-12-14', '2026-12-20', $2, $3, $4, 'weekly') returning id",
      [companyId, status, 260 * employeeIds.length, 215 * employeeIds.length],
    )
  )[0];
  for (const employeeId of employeeIds) {
    await sql(
      "insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, federal_withholding, social_security, medicare, state_withholding) " +
        "values ($1, $2, 10, 2, 20, 260, 0, 0, 260, 45, 215, 20, 16.12, 3.77, 5)",
      [run.id, employeeId],
    );
  }
  return run.id;
}

function ctx(id: number | string) {
  return { params: Promise.resolve({ id: String(id) }) };
}

function decode(content: string) {
  return Buffer.from(content, "base64").toString("utf8");
}

describe("owner email resolution", () => {
  it("resolves the company owner's account email", async () => {
    const owner = await setupCompany("owner-resolve");
    const resolved = await resolveCompanyOwnerEmail(owner.companyId);
    assert.equal(resolved.email, owner.email);
    assert.equal(resolved.source, "company_owner");
  });

  it("prefers the original owner when more admins are added later", async () => {
    const owner = await setupCompany("owner-multi");
    await sql("insert into company_admins (company_id, sub, email) values ($1, 'aaa-later-admin', 'later-admin@example.com')", [
      owner.companyId,
    ]);
    const resolved = await resolveCompanyOwnerEmail(owner.companyId);
    assert.equal(resolved.email, owner.email);
  });

  it("falls back to the admin record email, then to an owner invite", async () => {
    const owner = await setupCompany("owner-fallback");
    await sql("update company_admins set sub = 'legacy-admin', email = 'legacy-owner@example.com' where company_id = $1", [
      owner.companyId,
    ]);
    assert.equal((await resolveCompanyOwnerEmail(owner.companyId)).email, "legacy-owner@example.com");

    await sql("delete from company_admins where company_id = $1", [owner.companyId]);
    await sql(
      "insert into company_invites (company_id, email, role, invited_by) values ($1, 'invited-owner@example.com', 'admin', 'firm')",
      [owner.companyId],
    );
    const invited = await resolveCompanyOwnerEmail(owner.companyId);
    assert.equal(invited.email, "invited-owner@example.com");
    assert.equal(invited.source, "owner_invite");

    await sql("delete from company_invites where company_id = $1", [owner.companyId]);
    assert.equal((await resolveCompanyOwnerEmail(owner.companyId)).source, "none");
  });

  it("masks email addresses and SSNs", () => {
    assert.equal(maskEmail("owner@example.com"), "ow***@example.com");
    assert.equal(maskSensitiveNumbers("SSN 123-45-6789 and SSN: 987654321"), "SSN ***-**-6789 and SSN: *****4321");
    assert.equal(maskSensitiveNumbers("Gross 1234.56"), "Gross 1234.56");
  });
});

describe("report bundle", () => {
  it("attaches every report plus the .ach file when bank details exist", async () => {
    const owner = await setupCompany("bundle-ach");
    await sql("update companies set ein = $2, ach_bank_routing = $3, ach_bank_name = 'Test Bank' where id = $1", [
      owner.companyId,
      encryptSecret("123456789"),
      encryptSecret("021000021"),
    ]);
    const emp = await addEmployee(owner.companyId, "Ada", "Lovelace", { routing: "011000015", account: "987654321" });
    const runId = await addPayRun(owner.companyId, [emp]);
    const bundle = await buildOwnerPayrollReportBundle(owner.companyId, runId);
    const names = bundle.attachments.map((a) => a.filename);
    for (const expected of [
      `blossom-payroll-register-${runId}.csv`,
      `blossom-payroll-register-${runId}.pdf`,
      `blossom-cash-requirement-${runId}.csv`,
      `blossom-tax-liability-eftps-${runId}.csv`,
      `blossom-labor-cost-${runId}.csv`,
      `blossom-workers-comp-${runId}.csv`,
      `blossom-qbo-journal-run-${runId}.iif`,
      `blossom-qbo-journal-run-${runId}.csv`,
      `blossom-xero-journal-run-${runId}.csv`,
      `blossom-payroll-${runId}.ach`,
    ]) {
      assert.ok(names.includes(expected), `missing ${expected} in ${names.join(", ")}`);
    }
    assert.equal(bundle.achIncluded, true);
    const ach = bundle.attachments.find((a) => a.filename.endsWith(".ach"))!;
    assert.ok(ach.content.includes("987654321"), "ACH file keeps bank details for the bank");
    assert.match(bundle.text, /Pay period: 2026-12-14 to 2026-12-20/);
    assert.match(bundle.text, /Pay date: 2026-12-25/);
    assert.match(bundle.text, /Total gross pay: \$260\.00/);
    assert.match(bundle.text, /Total net pay: \$215\.00/);
    assert.match(bundle.text, /IRS EFTPS federal deposit/);
    assert.match(bundle.text, /Upload the attached \.ach file/);
    assert.match(bundle.html, /Attached reports/);
    const tax = bundle.attachments.find((a) => a.filename.includes("tax-liability"))!;
    assert.match(tax.content, /Total federal deposit/);
    assert.match(tax.content, /State income tax withheld,5\.00/);
  });

  it("omits the .ach file and explains why when bank details are missing", async () => {
    const owner = await setupCompany("bundle-noach");
    const emp = await addEmployee(owner.companyId, "No", "Bank");
    const runId = await addPayRun(owner.companyId, [emp]);
    const bundle = await buildOwnerPayrollReportBundle(owner.companyId, runId);
    assert.equal(bundle.achIncluded, false);
    assert.ok(!bundle.attachments.some((a) => a.filename.endsWith(".ach")));
    assert.equal(bundle.attachments.length, 9);
    assert.match(bundle.achNote, /not attached because/);
    assert.match(bundle.text, /Bank ACH settings/);
    assert.match(bundle.html, /not attached because/);
  });

  it("builds a Resend payload with base64 attachments", async () => {
    const owner = await setupCompany("bundle-payload");
    const emp = await addEmployee(owner.companyId, "Pay", "Load");
    const runId = await addPayRun(owner.companyId, [emp]);
    const bundle = await buildOwnerPayrollReportBundle(owner.companyId, runId);
    process.env.MAIL_FROM = "Blossom Payroll <reports@blossompayroll.com>";
    const payload = buildResendPayload(bundle, owner.email);
    delete process.env.MAIL_FROM;
    assert.equal(payload.from, "Blossom Payroll <reports@blossompayroll.com>");
    assert.deepEqual(payload.to, [owner.email]);
    assert.equal(typeof payload.html, "string");
    const attachments = payload.attachments as Array<{ filename: string; content: string; content_type: string }>;
    assert.equal(attachments.length, bundle.attachments.length);
    for (const a of attachments) assert.match(a.content, /^[A-Za-z0-9+/=]+$/);
    const pdf = attachments.find((a) => a.filename.endsWith(".pdf"))!;
    assert.ok(decode(pdf.content).startsWith("%PDF"));
    const register = attachments.find((a) => a.filename.includes("register") && a.filename.endsWith(".csv"))!;
    assert.match(decode(register.content), /Ada|Pay Load/);
  });
});

describe("sending", () => {
  it("sends through Resend to the owner and audits PAYROLL_REPORTS_EMAILED", async () => {
    const owner = await setupCompany("send-ok");
    const emp = await addEmployee(owner.companyId, "Send", "Ok");
    const runId = await addPayRun(owner.companyId, [emp]);
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = stubResend();
    const result = await sendOwnerPayrollReportsEmail({ companyId: owner.companyId, runId });
    assert.equal(result.status, "sent");
    assert.equal(result.recipient, owner.email);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.resend.com/emails");
    assert.equal(calls[0].auth, "Bearer re_test_key");
    assert.deepEqual(calls[0].body.to, [owner.email]);
    assert.ok(Array.isArray(calls[0].body.attachments));
    const audit = await sql<{ action: string; new_values: string }>(
      "select action, new_values::text as new_values from audit_log where company_id = $1 and entity_id = $2 and action like 'PAYROLL_REPORTS%' order by id desc limit 1",
      [owner.companyId, String(runId)],
    );
    assert.equal(audit[0].action, "PAYROLL_REPORTS_EMAILED");
    assert.ok(!audit[0].new_values.includes(owner.email), "audit stores the masked recipient");
    assert.ok(audit[0].new_values.includes("blossom-payroll-register"));
  });

  it("skips gracefully when RESEND_API_KEY is unset", async () => {
    const owner = await setupCompany("send-nokey");
    const emp = await addEmployee(owner.companyId, "No", "Key");
    const runId = await addPayRun(owner.companyId, [emp]);
    delete process.env.RESEND_API_KEY;
    const calls = stubResend();
    const result = await sendOwnerPayrollReportsEmail({ companyId: owner.companyId, runId });
    assert.equal(result.status, "skipped");
    assert.equal(calls.length, 0);
    assert.match(result.detail, /RESEND_API_KEY/);
  });

  it("never throws when Resend fails or the network errors", async () => {
    const owner = await setupCompany("send-fail");
    const emp = await addEmployee(owner.companyId, "Send", "Fail");
    const runId = await addPayRun(owner.companyId, [emp]);
    process.env.RESEND_API_KEY = "re_test_key";
    stubResend(422, { message: "Invalid from address" });
    const rejected = await sendOwnerPayrollReportsEmail({ companyId: owner.companyId, runId });
    assert.equal(rejected.status, "failed");

    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const errored = await sendOwnerPayrollReportsEmail({ companyId: owner.companyId, runId });
    assert.equal(errored.status, "failed");
    const audit = await sql<{ action: string }>(
      "select action from audit_log where company_id = $1 and action = 'PAYROLL_REPORTS_EMAIL_FAILED'",
      [owner.companyId],
    );
    assert.ok(audit.length >= 2);
  });

  it("does not email reports for a run in another company", async () => {
    const owner = await setupCompany("send-tenant");
    const other = await setupCompany("send-tenant-other");
    const emp = await addEmployee(owner.companyId, "Ten", "Ant");
    const runId = await addPayRun(owner.companyId, [emp]);
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = stubResend();
    const result = await sendOwnerPayrollReportsEmail({ companyId: other.companyId, runId });
    assert.equal(result.status, "failed");
    assert.equal(calls.length, 0);
  });
});

describe("automatic delivery", () => {
  async function approvedWeek(companyId: number, employeeId: number) {
    for (const day of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
         values ($1, $2, '09:00', '17:00', 0, 'approved', '', 0)`,
        [employeeId, day],
      );
    }
    void companyId;
  }

  it("emails the owner automatically when payroll runs", async () => {
    const owner = await setupCompany("auto-send");
    const emp = await addEmployee(owner.companyId, "Auto", "Mail");
    await approvedWeek(owner.companyId, emp);
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = stubResend();
    const run = await runPayrollForCompany({
      companyId: owner.companyId,
      start: "2026-12-14",
      end: "2026-12-20",
      frequency: "weekly",
      actorSub: owner.sub,
      actorEmail: owner.email,
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].body.to, [owner.email]);
    const attachments = calls[0].body.attachments as Array<{ filename: string }>;
    assert.ok(attachments.some((a) => a.filename === `blossom-payroll-register-${run.runId}.csv`));
  });

  it("completes the payroll run even when email delivery fails", async () => {
    const owner = await setupCompany("auto-fail");
    const emp = await addEmployee(owner.companyId, "Auto", "Fail");
    await approvedWeek(owner.companyId, emp);
    process.env.RESEND_API_KEY = "re_test_key";
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const run = await runPayrollForCompany({
      companyId: owner.companyId,
      start: "2026-12-14",
      end: "2026-12-20",
      frequency: "weekly",
      actorSub: owner.sub,
      actorEmail: owner.email,
    });
    const stored = await sql<{ status: string }>("select status from pay_runs where id = $1", [run.runId]);
    assert.equal(stored[0].status, "processed");
  });
});

describe("manual resend endpoint", () => {
  it("requires sign-in", async () => {
    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "owner-report-email-test";
    try {
      const response = await emailReports(
        new Request("https://blossompayroll.com/api/payroll/runs/1/email-reports", { method: "POST" }),
        ctx(1),
      );
      assert.equal(response.status, 401);
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });

  it("emails the owner and reports the recipient", async () => {
    const owner = await setupCompany("route-ok");
    const emp = await addEmployee(owner.companyId, "Route", "Ok");
    const runId = await addPayRun(owner.companyId, [emp]);
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = stubResend();
    const response = await emailReports(
      new Request(`http://127.0.0.1/api/payroll/runs/${runId}/email-reports`, { method: "POST", headers: { cookie: owner.cookie } }),
      ctx(runId),
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; recipient: string; attachments: string[] };
    assert.equal(body.ok, true);
    assert.equal(body.recipient, owner.email);
    assert.ok(body.attachments.length >= 9);
    assert.equal(calls.length, 1);
  });

  it("hides other companies' pay runs", async () => {
    const owner = await setupCompany("route-owner");
    const other = await setupCompany("route-other");
    const emp = await addEmployee(owner.companyId, "Iso", "Late");
    const runId = await addPayRun(owner.companyId, [emp]);
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = stubResend();
    const response = await emailReports(
      new Request(`http://127.0.0.1/api/payroll/runs/${runId}/email-reports`, { method: "POST", headers: { cookie: other.cookie } }),
      ctx(runId),
    );
    assert.equal(response.status, 404);
    assert.equal(calls.length, 0);
  });

  it("reports missing email configuration", async () => {
    const owner = await setupCompany("route-void");
    const emp = await addEmployee(owner.companyId, "Void", "Run");
    const runId = await addPayRun(owner.companyId, [emp]);
    delete process.env.RESEND_API_KEY;
    const skipped = await emailReports(
      new Request(`http://127.0.0.1/api/payroll/runs/${runId}/email-reports`, { method: "POST", headers: { cookie: owner.cookie } }),
      ctx(runId),
    );
    assert.equal(skipped.status, 503);
  });
});
