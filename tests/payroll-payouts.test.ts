import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { encryptSecret } from "../src/lib/crypto-secret";
import { sql } from "../src/lib/db";
import { buildNachaFile, isValidAbaRouting, type NachaEntry } from "../src/lib/nacha";
import { amountToWords, buildPayrollChecksHtml, escapeHtml, integerToWords, type CheckStubLine } from "../src/lib/payroll-checks";
import { createSessionCookie } from "../src/lib/session";
import { federalDepositSummary } from "../src/lib/tax-deposit";
import { GET as getNacha } from "../src/app/api/payroll/runs/[id]/nacha/route";
import { GET as getChecks } from "../src/app/api/payroll/runs/[id]/checks/route";
import { GET as getDeposit } from "../src/app/api/payroll/runs/[id]/deposit-summary/route";

const origin = {
  bankRouting: "021000021",
  bankName: "Test Bank",
  companyName: "Blossom Test Co",
  ein: "12-3456789",
};

function entry(overrides: Partial<NachaEntry> = {}): NachaEntry {
  return {
    employeeId: 1,
    name: "Ada Lovelace",
    routing: "011000015",
    account: "123456789",
    accountType: "checking",
    netPay: 100,
    ...overrides,
  };
}

function records(content: string): string[] {
  const parts = content.split("\r\n");
  assert.equal(parts[parts.length - 1], "", "file ends with CRLF");
  return parts.slice(0, -1);
}

describe("NACHA PPD file", () => {
  it("writes 94-character records padded to a multiple of 10 lines", () => {
    const file = buildNachaFile({
      origin,
      entries: [entry(), entry({ employeeId: 2, name: "Grace Hopper", accountType: "savings", netPay: 250.5 })],
      effectiveDate: "2026-12-25",
      createdAt: new Date(Date.UTC(2026, 11, 23, 15, 4)),
    });
    const lines = records(file.content);
    assert.equal(lines.length % 10, 0);
    for (const line of lines) assert.equal(line.length, 94);
    assert.equal(lines[0][0], "1");
    assert.equal(lines[0].slice(1, 3), "01");
    assert.equal(lines[0].slice(3, 13), " 021000021");
    assert.equal(lines[0].slice(13, 23), "1123456789");
    assert.equal(lines[1].slice(0, 4), "5220");
    assert.equal(lines[1].slice(50, 53), "PPD");
    assert.equal(lines[1].slice(53, 63), "PAYROLL   ");
    assert.equal(lines[1].slice(69, 75), "261225");
    assert.equal(lines[2].slice(1, 3), "22");
    assert.equal(lines[3].slice(1, 3), "32");
    assert.equal(lines[2].slice(3, 12), "011000015");
    assert.equal(lines[2].slice(29, 39), "0000010000");
    assert.equal(lines[3].slice(29, 39), "0000025050");
    assert.equal(lines[4][0], "8");
    assert.equal(lines[5][0], "9");
    for (const pad of lines.slice(6)) assert.equal(pad, "9".repeat(94));
    assert.equal(lines.length, 10);
  });

  it("pads larger batches to the next 10-line block", () => {
    const entries = Array.from({ length: 7 }, (_, i) => entry({ employeeId: i + 1, netPay: 10 + i }));
    const lines = records(buildNachaFile({ origin, entries, effectiveDate: "2026-12-25" }).content);
    assert.equal(lines.length, 20);
    assert.equal(lines.filter((l) => l[0] === "6").length, 7);
  });

  it("validates ABA routing numbers with the standard checksum", () => {
    assert.equal(isValidAbaRouting("021000021"), true);
    assert.equal(isValidAbaRouting("011000015"), true);
    assert.equal(isValidAbaRouting("111000025"), true);
    assert.equal(isValidAbaRouting("021000022"), false);
    assert.equal(isValidAbaRouting("12345678"), false);
    assert.equal(isValidAbaRouting("1234567890"), false);
    assert.equal(isValidAbaRouting("02100002a"), false);
    assert.throws(() => buildNachaFile({ origin: { ...origin, bankRouting: "021000022" }, entries: [entry()], effectiveDate: "2026-12-25" }));
  });

  it("computes entry hash mod 10^10 and credit totals, skipping bad bank details", () => {
    const file = buildNachaFile({
      origin,
      entries: [
        entry({ routing: "011000015", netPay: 100.01 }),
        entry({ employeeId: 2, routing: "021000021", accountType: "savings", netPay: 200.02 }),
        entry({ employeeId: 3, routing: "111000025", netPay: 0.5 }),
        entry({ employeeId: 4, routing: "", account: "", netPay: 50 }),
        entry({ employeeId: 5, routing: "021000022", netPay: 75 }),
        entry({ employeeId: 6, netPay: 0 }),
      ],
      effectiveDate: "2026-12-25",
    });
    const lines = records(file.content);
    const expectedHash = String((1100001 + 2100002 + 11100002) % 10 ** 10).padStart(10, "0");
    const batchControl = lines.find((l) => l[0] === "8")!;
    const fileControl = lines.find((l) => l[0] === "9" && l !== "9".repeat(94))!;
    assert.equal(batchControl.slice(4, 10), "000003");
    assert.equal(batchControl.slice(10, 20), expectedHash);
    assert.equal(batchControl.slice(20, 32), "000000000000");
    assert.equal(batchControl.slice(32, 44), "000000030053");
    assert.equal(fileControl.slice(1, 7), "000001");
    assert.equal(fileControl.slice(13, 21), "00000003");
    assert.equal(fileControl.slice(21, 31), expectedHash);
    assert.equal(fileControl.slice(43, 55), "000000030053");
    assert.equal(file.entryCount, 3);
    assert.equal(file.totalCents, 30053);
    assert.deepEqual(
      file.skipped.map((s) => s.employeeId),
      [4, 5, 6],
    );
  });

  it("keeps the entry hash to the rightmost 10 digits", () => {
    const entries = Array.from({ length: 1200 }, (_, i) => entry({ employeeId: i + 1, routing: "123456780", netPay: 1 }));
    assert.equal(isValidAbaRouting("123456780"), true);
    const file = buildNachaFile({ origin, entries, effectiveDate: "2026-12-25" });
    const batchControl = records(file.content).find((l) => l[0] === "8")!;
    const sum = 12345678 * 1200;
    assert.ok(sum > 10 ** 10);
    assert.equal(batchControl.slice(10, 20), String(sum % 10 ** 10).padStart(10, "0"));
  });
});

describe("payroll checks", () => {
  it("spells out dollar amounts in check format", () => {
    assert.equal(integerToWords(0), "Zero");
    assert.equal(integerToWords(21), "Twenty-One");
    assert.equal(integerToWords(105), "One Hundred Five");
    assert.equal(integerToWords(1234), "One Thousand Two Hundred Thirty-Four");
    assert.equal(integerToWords(1000000), "One Million");
    assert.equal(amountToWords(1234.5), "One Thousand Two Hundred Thirty-Four and 50/100");
    assert.equal(amountToWords(0.99), "Zero and 99/100");
    assert.equal(amountToWords(215), "Two Hundred Fifteen and 00/100");
    assert.equal(amountToWords(19.999), "Twenty and 00/100");
  });

  it("escapes HTML", () => {
    assert.equal(escapeHtml(`<script>alert("x&y")</script>'`), "&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;&#39;");
  });

  const stub = (overrides: Partial<CheckStubLine> = {}): CheckStubLine => ({
    employeeId: 1,
    employeeName: "Ada Lovelace",
    regularHours: 10,
    overtimeHours: 2,
    regularPay: 200,
    overtimePay: 60,
    tips: 0,
    grossPay: 260,
    federalWithholding: 20,
    stateWithholding: 0,
    socialSecurity: 16.12,
    medicare: 3.77,
    retirementEmployee: 0,
    otherDeductions: 5.11,
    netPay: 215,
    ytdGross: 260,
    ytdNet: 215,
    ...overrides,
  });

  it("renders escaped top-check voucher pages with print controls", () => {
    const result = buildPayrollChecksHtml({
      runId: 7,
      company: { name: "Bob's <Bakery> & Co" },
      stubs: [stub({ employeeName: '<img src=x onerror="alert(1)">' }), stub({ employeeId: 2, netPay: 0 }), stub({ employeeId: 3, employeeName: "Grace Hopper", netPay: 1234.5 })],
      payDate: "2026-12-25",
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
      startCheckNumber: 5000,
    });
    assert.equal(result.checkCount, 2);
    assert.equal(result.skipped, 1);
    assert.ok(!result.html.includes("<img src=x"));
    assert.ok(!result.html.includes("<Bakery>"));
    assert.ok(result.html.includes("Bob&#39;s &lt;Bakery&gt; &amp; Co"));
    assert.ok(result.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(result.html.includes("Two Hundred Fifteen and 00/100"));
    assert.ok(result.html.includes("One Thousand Two Hundred Thirty-Four and 50/100"));
    assert.ok(result.html.includes(">5000<"));
    assert.ok(result.html.includes(">5001<"));
    assert.ok(result.html.includes("12/25/2026"));
    assert.ok(result.html.includes('onclick="window.print()"'));
    assert.ok(result.html.includes("@media print"));
    assert.ok(result.html.includes("@page{size:letter;margin:0}"));
    assert.equal((result.html.match(/<article class="page">/g) ?? []).length, 2);
    assert.equal((result.html.match(/<section class="voucher">/g) ?? []).length, 4);
  });
});

async function setupCompany(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Payout Owner",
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
      name: "Payout Owner",
      email,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie };
}

async function addEmployee(companyId: number, first: string, last: string, bank?: { routing: string; account: string; type: string }) {
  const department = (
    await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId])
  )[0];
  const email = first.toLowerCase() + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const inserted = await sql<{ id: number }>(
    "insert into employees " +
      "(company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status, bank_routing, bank_account, bank_account_type) " +
      "values ($1, $2, $3, 'Associate', $4, 20, 0.18, 0, 'weekly', 'staff', 'employee', '432-555-0100', $5, '2026-12-01', 'active', $6, $7, $8) returning id",
    [
      companyId,
      first,
      last,
      department.id,
      email,
      bank ? encryptSecret(bank.routing) : "",
      bank ? encryptSecret(bank.account) : "",
      bank?.type ?? "checking",
    ],
  );
  return inserted[0].id;
}

async function addPayRun(companyId: number, stubs: Array<{ employeeId: number; gross: number; net: number; fed: number; ss: number; med: number }>) {
  const grossTotal = stubs.reduce((s, x) => s + x.gross, 0);
  const netTotal = stubs.reduce((s, x) => s + x.net, 0);
  const run = (
    await sql<{ id: number }>(
      "insert into pay_runs (company_id, period_start, period_end, status, gross_total, net_total, pay_frequency) " +
        "values ($1, '2026-12-14', '2026-12-20', 'processed', $2, $3, 'weekly') returning id",
      [companyId, grossTotal, netTotal],
    )
  )[0];
  for (const stub of stubs) {
    await sql(
      "insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay, federal_withholding, social_security, medicare) " +
        "values ($1, $2, 10, 2, 20, $3, 0, 0, $3, $4, $5, $6, $7, $8)",
      [run.id, stub.employeeId, stub.gross, stub.fed + stub.ss + stub.med, stub.net, stub.fed, stub.ss, stub.med],
    );
  }
  return run.id;
}

function ctx(id: number | string) {
  return { params: Promise.resolve({ id: String(id) }) };
}

describe("payout routes", () => {
  it("requires sign-in for NACHA, checks, and deposit summary", async () => {
    // Signed-out requests are rejected when the app runs with sign-in enforced.
    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "payroll-payouts-test";
    try {
      for (const handler of [getNacha, getChecks, getDeposit]) {
        const response = await handler(new Request("https://blossompayroll.com/api/payroll/runs/1/x"), ctx(1));
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("content-disposition"), null);
      }
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });

  it("returns 400 when company ACH settings or employee bank details are missing", async () => {
    const { companyId, cookie } = await setupCompany("payout-missing");
    const emp = await addEmployee(companyId, "NoBank", "Person");
    const runId = await addPayRun(companyId, [{ employeeId: emp, gross: 260, net: 215, fed: 20, ss: 16.12, med: 3.77 }]);
    const headers = { cookie };

    const missingCompany = await getNacha(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/nacha`, { headers }), ctx(runId));
    assert.equal(missingCompany.status, 400);
    const problem = (await missingCompany.json()) as { code?: string };
    assert.equal(problem.code, "company_ach_settings_required");

    await sql("update companies set ein = '123456789', ach_bank_routing = '021000021' where id = $1", [companyId]);
    const missingBanks = await getNacha(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/nacha`, { headers }), ctx(runId));
    assert.equal(missingBanks.status, 400);
    assert.equal(((await missingBanks.json()) as { code?: string }).code, "no_direct_deposit");
  });

  it("downloads a NACHA file from encrypted employee bank details and prints checks", async () => {
    const { companyId, cookie } = await setupCompany("payout-ok");
    await sql("update companies set ein = '123456789', ach_bank_routing = '021000021', ach_bank_name = 'Test Bank' where id = $1", [companyId]);
    const a = await addEmployee(companyId, "Ada", "Lovelace", { routing: "011000015", account: "987654321", type: "checking" });
    const b = await addEmployee(companyId, "Grace", "Hopper", { routing: "021000021", account: "555444333", type: "savings" });
    const c = await addEmployee(companyId, "Alan", "Turing");
    const runId = await addPayRun(companyId, [
      { employeeId: a, gross: 260, net: 215, fed: 20, ss: 16.12, med: 3.77 },
      { employeeId: b, gross: 1000, net: 850.25, fed: 60, ss: 62, med: 14.5 },
      { employeeId: c, gross: 100, net: 90, fed: 5, ss: 6.2, med: 1.45 },
    ]);
    const headers = { cookie };

    const stored = await sql<{ bank_account: string }>("select bank_account from employees where id = $1", [a]);
    assert.ok(stored[0].bank_account.startsWith("enc:v1:"), "bank account stored encrypted");

    const nacha = await getNacha(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/nacha`, { headers }), ctx(runId));
    assert.equal(nacha.status, 200);
    assert.equal(nacha.headers.get("content-type"), "text/plain; charset=utf-8");
    assert.equal(nacha.headers.get("content-disposition"), `attachment; filename="blossom-payroll-${runId}.ach"`);
    assert.equal(nacha.headers.get("x-ach-entries"), "2");
    assert.equal(nacha.headers.get("x-ach-skipped"), "1");
    const lines = records(await nacha.text());
    assert.equal(lines.length % 10, 0);
    for (const line of lines) assert.equal(line.length, 94);
    const details = lines.filter((l) => l[0] === "6");
    assert.equal(details.length, 2);
    assert.ok(details.some((l) => l.slice(12, 29).trim() === "987654321" && l.slice(1, 3) === "22"));
    assert.ok(details.some((l) => l.slice(12, 29).trim() === "555444333" && l.slice(1, 3) === "32"));
    const batchControl = lines.find((l) => l[0] === "8")!;
    assert.equal(batchControl.slice(10, 20), String(1100001 + 2100002).padStart(10, "0"));
    assert.equal(batchControl.slice(32, 44), String(21500 + 85025).padStart(12, "0"));

    const checks = await getChecks(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/checks`, { headers }), ctx(runId));
    assert.equal(checks.status, 200);
    assert.match(checks.headers.get("content-type") ?? "", /text\/html/);
    const html = await checks.text();
    assert.equal(checks.headers.get("x-check-count"), "3");
    assert.ok(html.includes("Two Hundred Fifteen and 00/100"));
    assert.ok(html.includes("Eight Hundred Fifty and 25/100"));
    assert.ok(html.includes("Grace Hopper"));
    assert.ok(!html.includes("987654321"), "checks never print account numbers");

    const deposit = await getDeposit(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/deposit-summary`, { headers }), ctx(runId));
    assert.equal(deposit.status, 200);
    const { summary } = (await deposit.json()) as { summary: Awaited<ReturnType<typeof federalDepositSummary>> };
    assert.equal(summary.federalIncomeTax, 85);
    assert.equal(summary.employeeSocialSecurity, 84.32);
    assert.equal(summary.employerSocialSecurity, 84.32);
    assert.equal(summary.employeeMedicare, 19.72);
    assert.equal(summary.employerMedicare, 19.72);
    assert.equal(summary.additionalMedicare, 0);
    assert.equal(summary.totalForm941Deposit, 293.08);
    assert.equal(summary.futaAccrual, 8.16);
  });

  it("hides other companies' pay runs", async () => {
    const owner = await setupCompany("payout-owner");
    const other = await setupCompany("payout-other");
    const emp = await addEmployee(owner.companyId, "Own", "Er", { routing: "011000015", account: "111", type: "checking" });
    const runId = await addPayRun(owner.companyId, [{ employeeId: emp, gross: 260, net: 215, fed: 20, ss: 16.12, med: 3.77 }]);
    for (const handler of [getNacha, getChecks, getDeposit]) {
      const response = await handler(new Request(`http://127.0.0.1/api/payroll/runs/${runId}/x`, { headers: { cookie: other.cookie } }), ctx(runId));
      assert.equal(response.status, 404);
    }
  });
});
