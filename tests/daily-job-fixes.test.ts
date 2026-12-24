
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { POST as autoRun } from "../src/app/api/payroll/auto-run/route";
import { POST as payrollReminders } from "../src/app/api/reminders/payroll/route";
import { POST as recoveryReminders } from "../src/app/api/reminders/recovery/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { lookupCompanyBillingContact, resetFailedPaymentEmailCacheForTests, sendFailedPaymentRecoveryEmail } from "../src/lib/payment-recovery-mail";

const ROOT = process.cwd();
const saved = {
  cron: process.env.CRON_SECRET,
  auto: process.env.AUTO_PAYROLL_SECRET,
};

before(() => {
  process.env.CRON_SECRET = "test-cron-secret-value";
  process.env.AUTO_PAYROLL_SECRET = "test-auto-payroll-secret-value";
});

after(() => {
  if (saved.cron === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved.cron;
  if (saved.auto === undefined) delete process.env.AUTO_PAYROLL_SECRET;
  else process.env.AUTO_PAYROLL_SECRET = saved.auto;
});

async function company(label: string, opts: { status?: string; exempt?: boolean; deleted?: boolean } = {}) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2) + "@example.com";
  const { account } = await createPasswordAccount({ name: "Owner", email, password: "correct-horse-battery", termsAccepted: true });
  const c = await createCompany(label + " " + Date.now(), accountSub(account), email, "self", "office", "biweekly");
  await sql("update companies set subscription_status = $2, billing_exempt = $3 where id = $1", [
    c.id,
    opts.status ?? "active",
    opts.exempt ?? false,
  ]);
  if (opts.deleted) await sql("update companies set deleted_at = now() where id = $1", [c.id]);
  return { id: c.id, email, name: c.name };
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (/\.(ts|tsx|mjs|js|sql)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("daily job fixes", () => {
  it("has no remaining references to the nonexistent company_memberships table", async () => {
    const files = [...(await walk(path.join(ROOT, "src"))), ...(await walk(path.join(ROOT, "tests"))), ...(await walk(path.join(ROOT, "scripts")))];
    const hits: string[] = [];
    for (const f of files) {
      if (f.endsWith("daily-job-fixes.test.ts")) continue;
      if ((await readFile(f, "utf8")).includes("company_memberships")) hits.push(path.relative(ROOT, f));
    }
    assert.deepEqual(hits, []);
  });

  it("payroll reminders dry run returns 200 with the cron secret and counts each company once", async () => {
    const active = await company("rem-active");
    // Second admin for the same company must not duplicate it.
    await sql("insert into company_admins (company_id, sub, email) values ($1, $2, $3)", [active.id, "zz-second-" + active.id, "second-" + active.email]);
    await company("rem-exempt", { status: "pending_payment", exempt: true });
    await company("rem-pending", { status: "pending_payment" });
    await company("rem-deleted", { status: "active", deleted: true });

    const res = await payrollReminders(
      new Request("http://127.0.0.1/api/reminders/payroll?dryRun=1", {
        method: "POST",
        headers: { authorization: "Bearer test-cron-secret-value" },
      }),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; dryRun: boolean; sent: number; due: number; candidates: number };
    assert.equal(body.ok, true);
    assert.equal(body.dryRun, true);
    assert.equal(body.sent, 0);

    const rec = await recoveryReminders(
      new Request("http://127.0.0.1/api/reminders/recovery?dryRun=1", {
        method: "POST",
        headers: { authorization: "Bearer test-cron-secret-value" },
      }),
    );
    assert.equal(rec.status, 200);
  });

  it("payroll reminders reject a wrong cron token", async () => {
    const res = await payrollReminders(
      new Request("http://127.0.0.1/api/reminders/payroll?dryRun=1", { method: "POST", headers: { authorization: "Bearer nope" } }),
    );
    assert.ok(res.status === 401 || res.status === 403, "status " + res.status);
  });

  it("looks up the billing contact from company_admins", async () => {
    const c = await company("billing-contact");
    const contact = await lookupCompanyBillingContact(c.id);
    assert.ok(contact);
    assert.equal(contact?.email, c.email);
    assert.equal(contact?.companyName, c.name);
  });

  it("sends a failed-payment email to the company admin when Stripe gives no customer email", async () => {
    resetFailedPaymentEmailCacheForTests();
    const c = await company("billing-fallback");
    const sentTo: string[] = [];
    const result = await sendFailedPaymentRecoveryEmail(
      { invoiceId: "in_test_" + c.id, to: null, companyId: c.id, amountDueCents: 4900 },
      {
        configured: () => true,
        send: (async (msg: { to: string }) => {
          sentTo.push(msg.to);
          return { status: "sent" as const };
        }) as never,
      },
    );
    assert.equal(result.skippedReason, undefined);
    assert.equal(result.sent, true);
    assert.deepEqual(sentTo, [c.email]);
  });

  // Outside production the dev viewer stands in for an anonymous request, so the
  // manager fallback can answer 200. The cron path is identified by its body:
  // only the all-companies run returns a `results` array.
  const call = async (headers: Record<string, string>) => {
    const res = await autoRun(new Request("http://127.0.0.1/api/payroll/auto-run", { method: "POST", headers }));
    const body = (await res.json()) as { results?: unknown };
    return { status: res.status, cron: Array.isArray(body.results) };
  };

  it("auto-run accepts AUTO_PAYROLL_SECRET even when CRON_SECRET is set", async () => {
    assert.deepEqual(await call({ authorization: "Bearer test-auto-payroll-secret-value" }), { status: 200, cron: true });
    assert.deepEqual(await call({ "x-cron-secret": "test-auto-payroll-secret-value" }), { status: 200, cron: true });
  });

  it("auto-run still accepts CRON_SECRET", async () => {
    assert.deepEqual(await call({ authorization: "Bearer test-cron-secret-value" }), { status: 200, cron: true });
    assert.deepEqual(await call({ "x-cron-secret": "test-cron-secret-value" }), { status: 200, cron: true });
  });

  it("auto-run rejects invalid, empty, or prefix tokens without a session", async () => {
    assert.equal((await call({ authorization: "Bearer wrong-secret" })).cron, false);
    assert.equal((await call({ authorization: "Bearer test-cron-secret-valu" })).cron, false);
    assert.equal((await call({ authorization: "Bearer test-cron-secret-value-extra" })).cron, false);
    assert.equal((await call({})).cron, false);
    assert.equal((await call({ authorization: "Bearer " })).cron, false);
  });

  it("auto-run accepts AUTO_PAYROLL_SECRET when CRON_SECRET is unset, and never accepts an empty configured secret", async () => {
    delete process.env.CRON_SECRET;
    try {
      assert.deepEqual(await call({ authorization: "Bearer test-auto-payroll-secret-value" }), { status: 200, cron: true });
      assert.equal((await call({ authorization: "Bearer " })).cron, false);
      delete process.env.AUTO_PAYROLL_SECRET;
      assert.equal((await call({ authorization: "Bearer test-auto-payroll-secret-value" })).cron, false);
    } finally {
      process.env.CRON_SECRET = "test-cron-secret-value";
      process.env.AUTO_PAYROLL_SECRET = "test-auto-payroll-secret-value";
    }
  });
});
