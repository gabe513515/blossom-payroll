import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";
import {
  checkBaseUrl,
  checkEnvironment,
  deriveCompanyStatuses,
  isCheckConfigured,
  parseUsAddress,
  signCheckWebhookBody,
  verifyCheckWebhookSignature,
} from "../src/lib/check-payroll";
import { GET as getCheckStatus } from "../src/app/api/payroll/check/status/route";
import { POST as postCheckOnboard } from "../src/app/api/payroll/check/onboard/route";
import { POST as postCheckRun } from "../src/app/api/payroll/check/run/route";
import { POST as postCheckWebhook } from "../src/app/api/payroll/check/webhook/route";

type Call = { method: string; url: string; body: Record<string, unknown> | null; auth: string };

const realFetch = globalThis.fetch;
const savedEnv = {
  key: process.env.CHECK_API_KEY,
  env: process.env.CHECK_ENV,
  secret: process.env.CHECK_WEBHOOK_SECRET,
};

function setEnv(name: "CHECK_API_KEY" | "CHECK_ENV" | "CHECK_WEBHOOK_SECRET", value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeEach(() => {
  setEnv("CHECK_API_KEY", undefined);
  setEnv("CHECK_ENV", undefined);
  setEnv("CHECK_WEBHOOK_SECRET", undefined);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setEnv("CHECK_API_KEY", savedEnv.key);
  setEnv("CHECK_ENV", savedEnv.env);
  setEnv("CHECK_WEBHOOK_SECRET", savedEnv.secret);
});

async function setupCompany(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Check Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(label + " Co", accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [
    company.id,
  ]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      name: "Check Owner",
      email,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email };
}

async function addEmployee(companyId: number, first: string, last: string) {
  const department = (
    await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId])
  )[0];
  const email = first.toLowerCase() + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const inserted = await sql<{ id: number }>(
    "insert into employees " +
      "(company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status) " +
      "values ($1, $2, $3, 'Associate', $4, 20, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $5, '2026-12-01', 'active') returning id",
    [companyId, first, last, department.id, email],
  );
  return inserted[0].id;
}

async function addPayRun(companyId: number, employeeIds: number[]) {
  const run = (
    await sql<{ id: number }>(
      "insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency) " +
        "values ($1, '2026-12-14', '2026-12-20', 'processed', 500, 410, 'weekly') returning id",
      [companyId],
    )
  )[0];
  for (const employeeId of employeeIds) {
    await sql(
      "insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay) " +
        "values ($1, $2, 10, 2, 20, 200, 60, 0, 260, 45, 215)",
      [run.id, employeeId],
    );
  }
  return run.id;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

/** Mock Check API. Records every call and never reaches the network. */
function mockCheck(options: { onboardStatus?: string; previewStatus?: string } = {}) {
  const calls: Call[] = [];
  let employeeCounter = 0;
  const onboardStatus = options.onboardStatus ?? "blocking";
  const companyObject = (id: string) => ({
    id,
    onboard:
      onboardStatus === "completed"
        ? { status: "completed", blocking_steps: [], remaining_steps: [] }
        : {
            status: "blocking",
            blocking_steps: ["bank_account", "setup_parameters", "filing_authorization"],
            remaining_steps: ["bank_account", "setup_parameters", "filing_authorization"],
            bank_account: ["bank_account_exists"],
            setup_parameters: [{ id: "jur_fed", name: "Federal", status: "blocking" }],
            filing_authorization: [{ id: "frm_8655", name: "Federal Form 8655", status: "blocking" }],
          },
  });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers ?? {});
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ method, url, body, auth: headers.get("authorization") ?? "" });
    const path = new URL(url).pathname;
    if (method === "POST" && path === "/companies") return json({ ...companyObject("com_mock_1"), ...(body ?? {}) }, 201);
    if (method === "GET" && /^\/companies\/[^/]+$/.test(path)) return json(companyObject(path.split("/")[2]));
    if (method === "GET" && path === "/workplaces") return json({ results: [{ id: "wrk_mock_1", company: "com_mock_1" }] });
    if (method === "POST" && path === "/workplaces") return json({ id: "wrk_mock_new", company: "com_mock_1" }, 201);
    if (method === "POST" && path === "/employees") {
      employeeCounter++;
      return json({ id: "emp_mock_" + employeeCounter, company: "com_mock_1", ...(body ?? {}) }, 201);
    }
    if (method === "POST" && /^\/companies\/[^/]+\/onboard$/.test(path)) {
      return json({ url: "https://onboard.checkhq.com/mock-link" });
    }
    if (method === "POST" && path === "/payrolls") {
      return json({ id: "pay_mock_1", company: "com_mock_1", status: "draft", preview: null }, 201);
    }
    if (method === "GET" && /^\/payrolls\/[^/]+\/preview$/.test(path)) {
      return json({
        id: "pay_mock_1",
        company: "com_mock_1",
        status: "draft",
        preview: { status: options.previewStatus ?? "succeeded", started_at: "2026-12-21T00:00:00Z" },
      });
    }
    if (method === "POST" && /^\/payrolls\/[^/]+\/approve$/.test(path)) {
      return json({ id: "pay_mock_1", company: "com_mock_1", status: "pending" });
    }
    return json({ error: { type: "not_found", message: "unexpected " + method + " " + path } }, 404);
  }) as typeof fetch;
  return calls;
}

function post(path: string, cookie: string | null, body: unknown = {}) {
  return new Request("https://blossompayroll.com" + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

describe("Check embedded payroll migration", () => {
  it("adds the Check columns to companies, employees, and pay_runs (SQLite parity)", async () => {
    const migration = readFileSync("migrations/045_check_embedded_payroll.sql", "utf8");
    for (const column of [
      "check_company_id",
      "check_onboarding_status",
      "check_bank_status",
      "check_tax_status",
      "check_updated_at",
    ]) {
      assert.match(migration, new RegExp("alter table companies add column if not exists " + column + "\\b"));
    }
    assert.match(migration, /alter table employees add column if not exists check_employee_id\b/);
    assert.match(migration, /alter table pay_runs add column if not exists check_payroll_id\b/);
    assert.match(migration, /alter table pay_runs add column if not exists check_payroll_status\b/);

    const columns = async (table: string) =>
      (await sql<{ name: string }>("select name from pragma_table_info('" + table + "')")).map((row) => row.name);
    const companies = await columns("companies");
    for (const column of [
      "check_company_id",
      "check_workplace_id",
      "check_onboarding_status",
      "check_bank_status",
      "check_tax_status",
      "check_updated_at",
    ]) {
      assert.ok(companies.includes(column), "companies." + column + " missing");
    }
    assert.ok((await columns("employees")).includes("check_employee_id"));
    const runs = await columns("pay_runs");
    assert.ok(runs.includes("check_payroll_id"));
    assert.ok(runs.includes("check_payroll_status"));
    const applied = await sql<{ name: string }>("select name from schema_migrations where name = $1", [
      "045_check_embedded_payroll.sql",
    ]);
    assert.equal(applied.length, 1);
  });

  it("defaults new companies to not_started Check statuses", async () => {
    const { companyId } = await setupCompany("defaults");
    const row = (
      await sql<{ check_onboarding_status: string; check_bank_status: string; check_tax_status: string }>(
        "select check_onboarding_status, check_bank_status, check_tax_status from companies where id = $1",
        [companyId],
      )
    )[0];
    assert.deepEqual(
      { ...row },
      { check_onboarding_status: "not_started", check_bank_status: "not_started", check_tax_status: "not_started" },
    );
  });
});

describe("Check configuration", () => {
  it("is unconfigured without CHECK_API_KEY and defaults to sandbox when set", () => {
    assert.equal(isCheckConfigured(), false);
    process.env.CHECK_API_KEY = "test_key";
    assert.equal(isCheckConfigured(), true);
    assert.equal(checkEnvironment(), "sandbox");
    assert.equal(checkBaseUrl(), "https://sandbox.checkhq.com");
    process.env.CHECK_ENV = "production";
    assert.equal(checkEnvironment(), "production");
    assert.equal(checkBaseUrl(), "https://api.checkhq.com");
  });

  it("derives bank and tax statuses from the Check onboard object", () => {
    assert.deepEqual(
      deriveCompanyStatuses({
        id: "com_1",
        onboard: {
          status: "blocking",
          blocking_steps: ["bank_account", "filing_authorization"],
          remaining_steps: ["bank_account", "filing_authorization"],
        },
      }),
      { onboardingStatus: "blocking", bankStatus: "blocking", taxStatus: "blocking" },
    );
    assert.deepEqual(
      deriveCompanyStatuses({ id: "com_1", onboard: { status: "completed", blocking_steps: [], remaining_steps: [] } }),
      { onboardingStatus: "completed", bankStatus: "completed", taxStatus: "completed" },
    );
    assert.deepEqual(parseUsAddress("123 Main St, Austin, TX 78701"), {
      line1: "123 Main St",
      city: "Austin",
      state: "TX",
      postal_code: "78701",
    });
    assert.equal(parseUsAddress("somewhere downtown"), null);
  });
});

describe("Check routes when not configured", () => {
  it("status reports not configured and requires sign-in", async () => {
    const { cookie } = await setupCompany("status-off");
    const res = await getCheckStatus(new Request("https://blossompayroll.com/api/payroll/check/status", { headers: { cookie } }));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { configured: boolean; environment: string | null; setupNote: string };
    assert.equal(body.configured, false);
    assert.equal(body.environment, null);
    assert.match(body.setupNote, /not active yet/);
    assert.doesNotMatch(body.setupNote, /CHECK_API_KEY|CHECK_WEBHOOK_SECRET|Render/);

    // Signed-out requests are rejected when the app runs with sign-in enforced.
    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "check-payroll-test";
    try {
      const anon = await getCheckStatus(new Request("https://blossompayroll.com/api/payroll/check/status"));
      assert.equal(anon.status, 401);
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });

  it("onboard and run return an honest 503 without calling Check", async () => {
    const { companyId, cookie } = await setupCompany("guard");
    const employeeId = await addEmployee(companyId, "Gina", "Guard");
    const runId = await addPayRun(companyId, [employeeId]);
    let fetched = false;
    globalThis.fetch = (async () => {
      fetched = true;
      return json({});
    }) as typeof fetch;

    const onboard = await postCheckOnboard(post("/api/payroll/check/onboard", cookie));
    assert.equal(onboard.status, 503);
    const onboardBody = (await onboard.json()) as { code: string; error: string };
    assert.equal(onboardBody.code, "check_not_configured");
    assert.match(onboardBody.error, /not active yet/);

    const run = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(run.status, 503);
    assert.equal(((await run.json()) as { code: string }).code, "check_not_configured");
    assert.equal(fetched, false);

    const stored = (await sql<{ check_payroll_id: string | null }>("select check_payroll_id from pay_runs where id = $1", [runId]))[0];
    assert.equal(stored.check_payroll_id, null);

    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "check-payroll-test";
    try {
      const anon = await postCheckRun(post("/api/payroll/check/run", null, { runId }));
      assert.equal(anon.status, 401);
      const anonOnboard = await postCheckOnboard(post("/api/payroll/check/onboard", null));
      assert.equal(anonOnboard.status, 401);
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });
});

describe("Check onboarding and employee sync", () => {
  it("creates the Check company, syncs active employees, and returns the onboarding link", async () => {
    process.env.CHECK_API_KEY = "sandbox_key";
    const { companyId, cookie } = await setupCompany("onboard");
    const a = await addEmployee(companyId, "Ana", "Lopez");
    const b = await addEmployee(companyId, "Ben", "Ortiz");
    const calls = mockCheck();

    const res = await postCheckOnboard(post("/api/payroll/check/onboard", cookie));
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      checkCompanyId: string;
      created: boolean;
      onboardingUrl: string;
      employeesSynced: number;
      environment: string;
    };
    assert.equal(body.checkCompanyId, "com_mock_1");
    assert.equal(body.created, true);
    assert.equal(body.onboardingUrl, "https://onboard.checkhq.com/mock-link");
    assert.equal(body.employeesSynced, 2);
    assert.equal(body.environment, "sandbox");

    assert.ok(calls.every((call) => call.url.startsWith("https://sandbox.checkhq.com/")));
    assert.ok(calls.every((call) => call.auth === "Bearer sandbox_key"));
    const createCompanyCall = calls.find((call) => call.method === "POST" && call.url.endsWith("/companies"));
    assert.ok(createCompanyCall);
    assert.equal(createCompanyCall?.body?.legal_name, "onboard Co");
    const employeeCalls = calls.filter((call) => call.method === "POST" && call.url.endsWith("/employees"));
    assert.equal(employeeCalls.length, 2);
    assert.deepEqual(employeeCalls[0].body?.workplaces, ["wrk_mock_1"]);
    const linkCall = calls.find((call) => call.url.endsWith("/onboard"));
    assert.equal(linkCall?.body?.signer_title, "Owner");

    const employees = await sql<{ id: number; check_employee_id: string | null }>(
      "select id, check_employee_id from employees where id in ($1, $2) order by id",
      [a, b],
    );
    assert.deepEqual(employees.map((row) => row.check_employee_id), ["emp_mock_1", "emp_mock_2"]);

    // Second onboarding reuses the linked company and does not recreate employees.
    const again = await postCheckOnboard(post("/api/payroll/check/onboard", cookie));
    assert.equal(again.status, 200);
    assert.equal(((await again.json()) as { created: boolean }).created, false);
    assert.equal(calls.filter((call) => call.method === "POST" && call.url.endsWith("/companies")).length, 1);
    assert.equal(calls.filter((call) => call.method === "POST" && call.url.endsWith("/employees")).length, 2);

    const status = await getCheckStatus(
      new Request("https://blossompayroll.com/api/payroll/check/status", { headers: { cookie } }),
    );
    const statusBody = (await status.json()) as {
      configured: boolean;
      environment: string;
      linked: boolean;
      company: { onboardingStatus: string; bankStatus: string; taxStatus: string };
      employees: { active: number; synced: number };
    };
    assert.equal(statusBody.configured, true);
    assert.equal(statusBody.environment, "sandbox");
    assert.equal(statusBody.linked, true);
    assert.equal(statusBody.company.onboardingStatus, "blocking");
    assert.equal(statusBody.company.bankStatus, "blocking");
    assert.equal(statusBody.company.taxStatus, "blocking");
    assert.deepEqual(statusBody.employees, { active: 2, synced: 2 });
  });
});

describe("Check payroll run submission", () => {
  it("creates, previews, and approves a payroll through Check and stores the status", async () => {
    process.env.CHECK_API_KEY = "sandbox_key";
    const { companyId, cookie } = await setupCompany("run");
    const employeeId = await addEmployee(companyId, "Rosa", "Diaz");
    const runId = await addPayRun(companyId, [employeeId]);
    const calls = mockCheck();

    const notLinked = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(notLinked.status, 409);

    assert.equal((await postCheckOnboard(post("/api/payroll/check/onboard", cookie))).status, 200);

    const res = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { checkPayrollId: string; checkPayrollStatus: string; approved: boolean; note: string };
    assert.equal(body.checkPayrollId, "pay_mock_1");
    assert.equal(body.checkPayrollStatus, "pending");
    assert.equal(body.approved, true);
    assert.match(body.note, /sandbox/i);

    const created = calls.find((call) => call.method === "POST" && new URL(call.url).pathname === "/payrolls");
    assert.ok(created);
    assert.equal(new URL(created!.url).searchParams.get("include_items"), "true");
    assert.equal(created?.body?.company, "com_mock_1");
    assert.equal(created?.body?.period_start, "2026-12-14");
    const items = created?.body?.items as Array<{ employee: string; payment_method: string; earnings: Array<{ type: string; amount: string; workplace: string }> }>;
    assert.equal(items.length, 1);
    assert.equal(items[0].employee, "emp_mock_1");
    assert.equal(items[0].payment_method, "direct_deposit");
    assert.deepEqual(
      items[0].earnings.map((earning) => [earning.type, earning.amount, earning.workplace]),
      [
        ["hourly", "200.00", "wrk_mock_1"],
        ["overtime", "60.00", "wrk_mock_1"],
      ],
    );
    const order = calls.map((call) => call.method + " " + new URL(call.url).pathname);
    assert.ok(order.indexOf("GET /payrolls/pay_mock_1/preview") < order.indexOf("POST /payrolls/pay_mock_1/approve"));

    const stored = (
      await sql<{ check_payroll_id: string; check_payroll_status: string }>(
        "select check_payroll_id, check_payroll_status from pay_runs where id = $1",
        [runId],
      )
    )[0];
    assert.equal(stored.check_payroll_id, "pay_mock_1");
    assert.equal(stored.check_payroll_status, "pending");

    // Resubmitting an already submitted run does not create or approve another payroll.
    const repeat = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(repeat.status, 200);
    assert.equal(((await repeat.json()) as { alreadySubmitted: boolean }).alreadySubmitted, true);
    assert.equal(calls.filter((call) => call.method === "POST" && new URL(call.url).pathname === "/payrolls").length, 1);
  });

  it("does not approve when the Check preview has not succeeded", async () => {
    process.env.CHECK_API_KEY = "sandbox_key";
    const { companyId, cookie } = await setupCompany("preview-fail");
    const employeeId = await addEmployee(companyId, "Pat", "Nguyen");
    const runId = await addPayRun(companyId, [employeeId]);
    const calls = mockCheck({ previewStatus: "failed" });
    assert.equal((await postCheckOnboard(post("/api/payroll/check/onboard", cookie))).status, 200);
    const res = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { approved: boolean; checkPayrollStatus: string };
    assert.equal(body.approved, false);
    assert.equal(body.checkPayrollStatus, "preview_failed");
    assert.equal(calls.filter((call) => call.url.endsWith("/approve")).length, 0);
  });

  it("refuses production submission until Check onboarding is complete", async () => {
    process.env.CHECK_API_KEY = "live_key";
    process.env.CHECK_ENV = "production";
    const { companyId, cookie } = await setupCompany("prod-guard");
    const employeeId = await addEmployee(companyId, "Lee", "Park");
    const runId = await addPayRun(companyId, [employeeId]);
    const calls = mockCheck({ onboardStatus: "blocking" });
    assert.equal((await postCheckOnboard(post("/api/payroll/check/onboard", cookie))).status, 200);
    assert.ok(calls.every((call) => call.url.startsWith("https://api.checkhq.com/")));
    const res = await postCheckRun(post("/api/payroll/check/run", cookie, { runId }));
    assert.equal(res.status, 409);
    assert.equal(((await res.json()) as { code: string }).code, "check_onboarding_incomplete");
    assert.equal(calls.filter((call) => new URL(call.url).pathname === "/payrolls").length, 0);
  });

  it("does not submit another company's pay run", async () => {
    process.env.CHECK_API_KEY = "sandbox_key";
    const owner = await setupCompany("owner-a");
    const other = await setupCompany("owner-b");
    const employeeId = await addEmployee(other.companyId, "Sam", "Other");
    const runId = await addPayRun(other.companyId, [employeeId]);
    mockCheck();
    assert.equal((await postCheckOnboard(post("/api/payroll/check/onboard", owner.cookie))).status, 200);
    const res = await postCheckRun(post("/api/payroll/check/run", owner.cookie, { runId }));
    assert.equal(res.status, 404);
  });
});

describe("Check webhook", () => {
  it("verifies hex HMAC-SHA256 signatures", () => {
    const body = JSON.stringify({ event: "updated", data: { id: "pay_1" } });
    const signature = signCheckWebhookBody(body, "whsec_test");
    assert.equal(verifyCheckWebhookSignature(body, signature, "whsec_test"), true);
    assert.equal(verifyCheckWebhookSignature(body, signature.toUpperCase(), "whsec_test"), true);
    assert.equal(verifyCheckWebhookSignature(body + " ", signature, "whsec_test"), false);
    assert.equal(verifyCheckWebhookSignature(body, signature, "wrong"), false);
    assert.equal(verifyCheckWebhookSignature(body, null, "whsec_test"), false);
    assert.equal(verifyCheckWebhookSignature(body, "zz", "whsec_test"), false);
  });

  it("rejects unsigned or badly signed events and updates statuses idempotently", async () => {
    const { companyId } = await setupCompany("webhook");
    const employeeId = await addEmployee(companyId, "Web", "Hook");
    const runId = await addPayRun(companyId, [employeeId]);
    await sql("update companies set check_company_id = 'com_hook_1' where id = $1", [companyId]);
    await sql("update pay_runs set check_payroll_id = 'pay_hook_1', check_payroll_status = 'pending' where id = $1", [runId]);

    const webhook = (body: string, headers: Record<string, string>) =>
      postCheckWebhook(
        new Request("https://blossompayroll.com/api/payroll/check/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body,
        }),
      );

    const payrollEvent = JSON.stringify({ event: "status_change", data: { id: "pay_hook_1", status: "paid" } });

    // Not configured at all.
    assert.equal((await webhook(payrollEvent, {})).status, 503);

    // API key set but no webhook secret: refuse rather than trust unverified events.
    process.env.CHECK_API_KEY = "sandbox_key";
    assert.equal((await webhook(payrollEvent, {})).status, 503);

    process.env.CHECK_WEBHOOK_SECRET = "whsec_test";
    assert.equal((await webhook(payrollEvent, {})).status, 401);
    assert.equal((await webhook(payrollEvent, { "check-signature": signCheckWebhookBody(payrollEvent, "other") })).status, 401);
    let status = (await sql<{ s: string }>("select check_payroll_status as s from pay_runs where id = $1", [runId]))[0].s;
    assert.equal(status, "pending");

    for (let i = 0; i < 2; i++) {
      const res = await webhook(payrollEvent, {
        "check-signature": signCheckWebhookBody(payrollEvent, "whsec_test"),
        "check-topic": "payroll",
      });
      assert.equal(res.status, 200);
      assert.equal(((await res.json()) as { updated: number }).updated, 1);
    }
    status = (await sql<{ s: string }>("select check_payroll_status as s from pay_runs where id = $1", [runId]))[0].s;
    assert.equal(status, "paid");

    const companyEvent = JSON.stringify({
      event: "updated",
      data: { id: "com_hook_1", onboard: { status: "completed", blocking_steps: [], remaining_steps: [] } },
    });
    for (let i = 0; i < 2; i++) {
      const res = await webhook(companyEvent, {
        "check-signature": signCheckWebhookBody(companyEvent, "whsec_test"),
        "check-topic": "company",
      });
      assert.equal(res.status, 200);
    }
    const company = (
      await sql<{ o: string; b: string; t: string }>(
        "select check_onboarding_status as o, check_bank_status as b, check_tax_status as t from companies where id = $1",
        [companyId],
      )
    )[0];
    assert.deepEqual({ ...company }, { o: "completed", b: "completed", t: "completed" });

    const ping = JSON.stringify({ message: "Test webhook" });
    const pingRes = await webhook(ping, { "check-signature": signCheckWebhookBody(ping, "whsec_test") });
    assert.equal(pingRes.status, 200);
  });
});
