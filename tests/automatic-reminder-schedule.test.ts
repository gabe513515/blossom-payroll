import assert from "node:assert/strict";
import { after, afterEach, before, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import { register } from "../src/instrumentation";
import { POST as taxPost } from "../src/app/api/cron/tax-reminders/route";
import { POST as workforcePost } from "../src/app/api/cron/workforce-reminders/route";
import type { TaxReminderDispatchResult } from "../src/lib/tax-reminders";
import type { WorkforceReminderDispatchSummary } from "../src/lib/workforce-reminders";
import {
  chicagoTime,
  runReminderSchedulerTick,
  startReminderScheduler,
  stopReminderScheduler,
  type ReminderSchedulerOptions,
} from "../src/lib/reminder-scheduler";
import { withReminderDispatchLock } from "../src/lib/reminder-dispatch-lock";

const production = { NODE_ENV: "production", NEXT_RUNTIME: "nodejs" };

function taxResult(today: string, failed = false): TaxReminderDispatchResult {
  return {
    ok: true,
    today,
    resendConfigured: true,
    companiesChecked: 1,
    due: failed ? 1 : 0,
    sent: 0,
    skippedAlreadySent: 0,
    skippedNotConfigured: 0,
    skippedNoOwnerEmail: 0,
    sentDeadlines: [],
  };
}

const workforceResult: WorkforceReminderDispatchSummary = {
  now: "2027-01-01T00:00:00.000Z",
  dryRun: false,
  mailConfigured: false,
  detected: 0,
  sent: 0,
  skippedDuplicate: 0,
  emailsSent: 0,
  emailsSkipped: 0,
  countsByKind: { missed_clock_out: 0, unapproved_timesheet: 0, upcoming_shift: 0, overtime_warning: 0 },
  items: [],
};

describe("automatic reminder scheduler", () => {
  let info: ReturnType<typeof mock.method>;
  let error: ReturnType<typeof mock.method>;

  before(() => {
    info = mock.method(console, "info", () => {});
    error = mock.method(console, "error", () => {});
  });
  afterEach(() => {
    stopReminderScheduler();
  });
  after(() => {
    info.mock.restore();
    error.mock.restore();
  });

  function setup(initial: string, overrides: ReminderSchedulerOptions = {}) {
    let current = new Date(initial);
    const taxCalls: Array<{ today: string; leadDays: number }> = [];
    const workforceCalls: string[] = [];
    const started = startReminderScheduler({
      env: production,
      now: () => current,
      tax: async (input) => {
        taxCalls.push(input);
        return overrides.tax ? overrides.tax(input) : taxResult(input.today);
      },
      workforce: async (input) => {
        workforceCalls.push(input.now.toISOString());
        return overrides.workforce ? overrides.workforce(input) : workforceResult;
      },
    });
    assert.equal(started, true);
    return {
      taxCalls,
      workforceCalls,
      async at(iso: string) {
        current = new Date(iso);
        await runReminderSchedulerTick();
      },
    };
  }

  it("runs employee reminders every 15 minutes and tax reminders once daily from 8 AM Central", async () => {
    const s = setup("2027-01-04T13:45:00Z");
    await s.at("2027-01-04T13:45:00Z"); // 7:45 AM CST
    assert.equal(s.workforceCalls.length, 1);
    assert.equal(s.taxCalls.length, 0);

    await s.at("2027-01-04T13:59:00Z");
    assert.equal(s.workforceCalls.length, 1);
    assert.equal(s.taxCalls.length, 0);

    await s.at("2027-01-04T14:00:00Z"); // 8:00 AM CST
    assert.equal(s.workforceCalls.length, 2);
    assert.deepEqual(s.taxCalls, [{ today: "2027-01-04", leadDays: 3 }]);

    await s.at("2027-01-04T14:01:00Z");
    await s.at("2027-01-04T14:15:00Z");
    await s.at("2027-01-05T05:59:00Z"); // 11:59 PM CST
    await s.at("2027-01-05T13:59:00Z");
    assert.equal(s.taxCalls.length, 1);
    assert.equal(s.workforceCalls.length, 5);

    await s.at("2027-01-05T14:00:00Z");
    assert.deepEqual(s.taxCalls[1], { today: "2027-01-05", leadDays: 3 });
  });

  it("follows Chicago daylight saving changes and catches up after a late start", async () => {
    assert.deepEqual(chicagoTime(new Date("2027-03-14T05:30:00Z")), { date: "2027-03-13", hour: 23 });
    const spring = setup("2027-03-14T12:59:00Z");
    await spring.at("2027-03-14T12:59:00Z");
    assert.equal(spring.taxCalls.length, 0);
    await spring.at("2027-03-14T13:00:00Z"); // 8 AM CDT
    assert.deepEqual(spring.taxCalls, [{ today: "2027-03-14", leadDays: 3 }]);
    stopReminderScheduler();

    const fall = setup("2027-11-07T13:59:00Z");
    await fall.at("2027-11-07T13:59:00Z"); // 7:59 AM CST
    assert.equal(fall.taxCalls.length, 0);
    await fall.at("2027-11-07T14:00:00Z");
    assert.deepEqual(fall.taxCalls, [{ today: "2027-11-07", leadDays: 3 }]);
    stopReminderScheduler();

    const late = setup("2027-01-10T23:00:00Z");
    await late.at("2027-01-10T23:00:00Z");
    await late.at("2027-01-10T23:01:00Z");
    assert.deepEqual(late.taxCalls, [{ today: "2027-01-10", leadDays: 3 }]);
  });

  it("starts only one timer across repeated starts", async () => {
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      let calls = 0;
      const options: ReminderSchedulerOptions = {
        env: production,
        now: () => new Date("2027-01-04T12:00:00Z"),
        tax: async (input) => taxResult(input.today),
        workforce: async () => {
          calls += 1;
          return workforceResult;
        },
      };
      assert.equal(startReminderScheduler(options), true);
      assert.equal(startReminderScheduler(options), false);
      assert.equal(calls, 0);
      mock.timers.tick(60_000);
      assert.equal(calls, 1);
      stopReminderScheduler();
      mock.timers.tick(60_000);
      assert.equal(calls, 1);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(startReminderScheduler(options), true);
      stopReminderScheduler();
    } finally {
      mock.timers.reset();
    }
  });

  it("skips overlapping ticks and releases the guard after completion", async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const s = setup("2027-01-04T14:00:00Z", {
      workforce: async () => {
        await blocked;
        return workforceResult;
      },
    });
    const first = s.at("2027-01-04T14:00:00Z");
    await s.at("2027-01-04T14:15:00Z");
    assert.equal(s.workforceCalls.length, 1);
    assert.equal(s.taxCalls.length, 0);
    assert.equal(startReminderScheduler({ env: production }), false);
    release();
    await first;
    assert.equal(s.taxCalls.length, 1);
    await s.at("2027-01-04T14:16:00Z");
    assert.equal(s.workforceCalls.length, 2);
  });

  it("isolates job failures and retries failed tax reminders after 15 minutes", async () => {
    let taxAttempts = 0;
    const s = setup("2027-01-04T14:00:00Z", {
      workforce: async () => {
        throw new Error("employee dispatch failed");
      },
      tax: async ({ today }) => {
        taxAttempts += 1;
        if (taxAttempts === 1) throw new Error("tax dispatch failed");
        return taxResult(today, taxAttempts === 2);
      },
    });
    await s.at("2027-01-04T14:00:00Z");
    assert.equal(taxAttempts, 1);
    await s.at("2027-01-04T14:14:00Z");
    assert.equal(taxAttempts, 1);
    await s.at("2027-01-04T14:15:00Z");
    assert.equal(taxAttempts, 2);
    await s.at("2027-01-04T14:30:00Z");
    assert.equal(taxAttempts, 3);
    await s.at("2027-01-04T15:00:00Z");
    assert.equal(taxAttempts, 3);
  });

  it("does not start in tests, development, builds, or the edge runtime", async () => {
    const disabled: Array<Record<string, string>> = [
      { NODE_ENV: "test" },
      { NODE_ENV: "development" },
      { ...production, NEXT_PHASE: "phase-production-build" },
      { ...production, NEXT_PHASE: "phase-export" },
      { ...production, npm_lifecycle_event: "build" },
      { ...production, npm_lifecycle_event: "test" },
      { ...production, NODE_TEST_CONTEXT: "child-v8" },
      { ...production, NEXT_RUNTIME: "edge" },
    ];
    for (const env of disabled) {
      assert.equal(startReminderScheduler({ env }), false, JSON.stringify(env));
    }
    await register();
    await runReminderSchedulerTick();
    // If instrumentation had started a scheduler, this production start would fail.
    assert.equal(startReminderScheduler({ env: production }), true);
  });

  it("serializes automatic and HTTP dispatches of the same job", async () => {
    const order: string[] = [];
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = withReminderDispatchLock("tax", async () => {
      order.push("first start");
      await blocked;
      throw new Error("failed");
    });
    const firstCheck = assert.rejects(first, /failed/);
    const second = withReminderDispatchLock("tax", async () => {
      order.push("second");
    });
    await withReminderDispatchLock("workforce", async () => {
      order.push("independent");
    });
    assert.deepEqual(order, ["first start", "independent"]);
    release();
    await Promise.all([firstCheck, second]);
    assert.deepEqual(order, ["first start", "independent", "second"]);
  });
});

describe("cron reminder routes through middleware", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const keys = ["NODE_ENV", "CRON_SECRET", "CURSOR_APP_ID", "RESEND_API_KEY"];
  const saved = new Map<string, string | undefined>();

  before(() => {
    for (const key of keys) saved.set(key, mutableEnv[key]);
    mutableEnv.NODE_ENV = "production";
    mutableEnv.CRON_SECRET = "scheduler-test-secret";
    delete mutableEnv.RESEND_API_KEY;
  });
  after(() => {
    for (const key of keys) {
      const value = saved.get(key);
      if (value === undefined) delete mutableEnv[key];
      else mutableEnv[key] = value;
    }
  });

  const routes = [
    { path: "/api/cron/tax-reminders", post: taxPost },
    { path: "/api/cron/workforce-reminders", post: workforcePost },
  ];

  async function send(path: string, handler: typeof taxPost, host: string, extra: Record<string, string> = {}) {
    const request = new NextRequest(`https://${host}${path}?dryRun=1`, {
      method: "POST",
      headers: { host, "user-agent": "cron-scheduler/1.0", ...extra },
    });
    const gate = middleware(request);
    if (gate.headers.get("x-middleware-next") !== "1") return gate;
    // Middleware runs in production mode; the handler uses the test database.
    mutableEnv.NODE_ENV = "test";
    try {
      return await handler(request);
    } finally {
      mutableEnv.NODE_ENV = "production";
    }
  }

  it("allows valid secret-authenticated server requests without an Origin header", async () => {
    for (const appId of ["", "published-app"]) {
      mutableEnv.CURSOR_APP_ID = appId;
      for (const host of ["blossompayroll.com", "blossom-payroll.onrender.com"]) {
        for (const route of routes) {
          const authHeaders: Array<Record<string, string>> = [
            { authorization: "Bearer scheduler-test-secret" },
            { "x-cron-secret": "scheduler-test-secret" },
          ];
          for (const auth of authHeaders) {
            const response = await send(route.path, route.post, host, auth);
            assert.equal(response.status, 200, `${host}${route.path}: ${await response.clone().text()}`);
          }
        }
      }
    }
  });

  it("returns 401 for missing, wrong, or unconfigured secrets", async () => {
    for (const appId of ["", "published-app"]) {
      mutableEnv.CURSOR_APP_ID = appId;
      for (const host of ["blossompayroll.com", "blossom-payroll.onrender.com"]) {
        for (const route of routes) {
          const cases: Array<Record<string, string>> = [{}, { authorization: "Bearer wrong" }, { "x-cron-secret": "wrong" }];
          for (const headers of cases) {
            const response = await send(route.path, route.post, host, headers);
            assert.equal(response.status, 401);
          }
        }
      }
    }
    delete mutableEnv.CRON_SECRET;
    for (const route of routes) {
      const response = await send(route.path, route.post, "blossompayroll.com", {
        authorization: "Bearer scheduler-test-secret",
      });
      assert.equal(response.status, 401);
    }
    mutableEnv.CRON_SECRET = "scheduler-test-secret";
  });

  it("keeps origin, firewall, and canonical redirect protection for other requests", () => {
    for (const path of ["/api/cron/other", "/api/cron/tax-reminders/other", "/api/employees", "/api/payroll/tax-calendar"]) {
      const canonical = middleware(new NextRequest(`https://blossompayroll.com${path}`, {
        method: "POST",
        headers: { host: "blossompayroll.com", authorization: "Bearer scheduler-test-secret" },
      }));
      assert.equal(canonical.status, 403, path);
      const render = middleware(new NextRequest(`https://blossom-payroll.onrender.com${path}`, {
        method: "POST",
        headers: { host: "blossom-payroll.onrender.com" },
      }));
      assert.equal(render.status, 301, path);
    }
    const blocked = middleware(new NextRequest("https://blossompayroll.com/api/cron/tax-reminders", {
      method: "POST",
      headers: {
        host: "blossompayroll.com",
        "user-agent": "sqlmap",
        authorization: "Bearer scheduler-test-secret",
      },
    }));
    assert.equal(blocked.status, 403);
  });
});
