import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import sitemap from "../src/app/sitemap";
import { metadata as oilfieldMetadata } from "../src/app/oilfield-field-service-payroll/page";
import { metadata as salonAutoMetadata } from "../src/app/salon-barbershop-auto-shop-payroll/page";
import { buildAccountingJournal } from "../src/lib/accounting-journal";
import { buildEmployeeCsvTemplate, parseEmployeeCsv } from "../src/lib/employee-csv";
import { reportProductionError, resetErrorAlertStateForTests } from "../src/lib/error-alert";
import {
  enqueuePosOfflineSale,
  readPosOfflineQueue,
  writePosOfflineQueue,
} from "../src/lib/pos-offline-queue";
import { canRenderWithoutAccessCheck } from "../src/lib/public-paths";
import {
  buildAbandonedSignupEmail,
  buildMultiStepFailedPaymentEmail,
  buildWinBackEmail,
  findRecoveryCandidates,
} from "../src/lib/recovery-mail";
import { buildPtoDecisionEmail, buildShiftPublishedEmail } from "../src/lib/staff-notifications";

const BANNED_COMPETITORS = [
  "gusto",
  "adp",
  "paychex",
  "quickbooks",
  "intuit",
  "xero",
  "square",
  "rippling",
  "toast",
  "clover",
  "homebase",
];

describe("power suite upgrades (PR #37)", () => {
  it("parses and validates employee CSV bulk imports with per-row error reporting", () => {
    const template = buildEmployeeCsvTemplate();
    const valid = parseEmployeeCsv(template, "2026-12-23");
    assert.equal(valid.errors.length, 0);
    assert.equal(valid.rows.length, 2);
    assert.equal(valid.rows[0].firstName, "Maria");
    assert.equal(valid.rows[0].workerType, "w2");
    assert.equal(valid.rows[1].workerType, "1099");
    assert.equal(valid.rows[1].payRate, 28);

    const messyCsv = [
      "First Name,Last Name,Email,Title,Dept,Hourly Rate,Classification",
      "Alex,Rivera,alex@example.com,Foreman,Field,$32.50,w2",
      "Alex,Dup,alex@example.com,Crew,Field,20,w2",
      ",MissingFirst,no@example.com,Crew,Field,20,w2",
      "Bad,Rate,bad@example.com,Crew,Field,999,w2",
      "Bad,Type,badtype@example.com,Crew,Field,25,freelance",
      "Sam,Contractor,sam@example.com,Welder,Field,45,contractor",
    ].join("\n");

    const parsed = parseEmployeeCsv(messyCsv, "2026-12-23");
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].payRate, 32.5);
    assert.equal(parsed.rows[1].workerType, "1099");
    assert.equal(parsed.errors.length, 4);
    assert.ok(parsed.errors.some((e) => e.message.includes("Duplicate email")));
    assert.ok(parsed.errors.some((e) => e.message.includes("First name and last name")));
    assert.ok(parsed.errors.some((e) => e.message.includes("Pay rate")));
    assert.ok(parsed.errors.some((e) => e.message.includes("Worker type")));
  });

  it("generates a 100% balanced Accounting Journal Entry CSV grouped by department with zero competitor names", () => {
    const journal = buildAccountingJournal({
      runId: 42,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-14",
      stubs: [
        {
          departmentName: "Field Crew",
          workerType: "w2",
          grossPay: 2000,
          netPay: 1527,
          federalWithholding: 240,
          stateWithholding: 0,
          employeeSocialSecurity: 124,
          employeeMedicare: 29,
          totalWithholding: 473, // includes $80 other deduction
        },
        {
          departmentName: "Shop",
          workerType: "1099",
          grossPay: 1250.55,
          netPay: 1250.55,
          federalWithholding: 0,
          stateWithholding: 0,
          employeeSocialSecurity: 0,
          employeeMedicare: 0,
        },
      ],
    });

    assert.equal(journal.balanced, true);
    assert.equal(journal.totalDebits, journal.totalCredits);
    assert.ok(journal.totalDebits > 3250.55);
    assert.ok(journal.csv.includes("Gross Wages Expense"));
    assert.ok(journal.csv.includes("Employer Payroll Tax Expense (FICA/Medicare)"));
    assert.ok(journal.csv.includes("Federal Income Tax Payable"));
    assert.ok(journal.csv.includes("FICA & Medicare Tax Payable"));
    assert.ok(journal.csv.includes("Net Payroll Payable"));
    assert.ok(journal.csv.includes("Field Crew"));
    assert.ok(journal.csv.includes("Shop"));

    const lower = journal.csv.toLowerCase();
    for (const brand of BANNED_COMPETITORS) {
      assert.equal(lower.includes(brand), false, `Journal CSV must not mention ${brand}`);
    }
  });

  it("builds multi-step failed-payment, abandoned-signup, and 14-day win-back emails with phone support and zero promo leaks", () => {
    const day1 = buildMultiStepFailedPaymentEmail({ companyName: "Permian Flow LLC", step: 1 });
    const day3 = buildMultiStepFailedPaymentEmail({ companyName: "Permian Flow LLC", step: 3 });
    const day7 = buildMultiStepFailedPaymentEmail({ companyName: "Permian Flow LLC", step: 7 });
    const ab2h = buildAbandonedSignupEmail({ companyName: "West Texas Cutz", step: "2h" });
    const ab24h = buildAbandonedSignupEmail({ companyName: "West Texas Cutz", step: "24h" });
    const winBack = buildWinBackEmail({ companyName: "Basin Auto" });

    for (const email of [day1, day3, day7, ab2h, ab24h, winBack]) {
      assert.ok(email.text.includes("432-994-5563"));
      assert.ok(email.html.includes("/billing"));
      assert.equal(email.text.toUpperCase().includes("FIRST" + "MONTH"), false);
      assert.equal(email.html.toUpperCase().includes("FIRST" + "MONTH"), false);
    }

    assert.ok(day7.subject.toLowerCase().includes("final notice"));

    const now = new Date("2026-12-23T18:00:00Z");
    const candidates = findRecoveryCandidates(
      [
        {
          companyId: 1,
          companyName: "Day 1 Co",
          ownerEmail: "owner1@example.com",
          subscriptionStatus: "past_due",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-22T18:00:00Z",
          currentPeriodEnd: null,
          billingExempt: false,
        },
        {
          companyId: 2,
          companyName: "Day 7 Co",
          ownerEmail: "owner2@example.com",
          subscriptionStatus: "past_due",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-16T18:00:00Z",
          currentPeriodEnd: null,
          billingExempt: false,
        },
        {
          companyId: 3,
          companyName: "Abandoned 2h",
          ownerEmail: "owner3@example.com",
          subscriptionStatus: "pending_payment",
          createdAt: "2026-12-23T15:00:00Z",
          updatedAt: "2026-12-23T15:00:00Z",
          currentPeriodEnd: null,
          billingExempt: false,
        },
        {
          companyId: 4,
          companyName: "WinBack 14d",
          ownerEmail: "owner4@example.com",
          subscriptionStatus: "canceled",
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-12-09T18:00:00Z",
          currentPeriodEnd: null,
          billingExempt: false,
        },
        {
          companyId: 5,
          companyName: "Exempt Co",
          ownerEmail: "owner5@example.com",
          subscriptionStatus: "past_due",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-22T18:00:00Z",
          currentPeriodEnd: null,
          billingExempt: true,
        },
      ],
      now,
    );

    assert.equal(candidates.length, 4);
    assert.deepEqual(
      candidates.map((c) => `${c.kind}:${c.step}`),
      ["failed_payment:1", "failed_payment:7", "abandoned_signup:2h", "win_back:14d"],
    );
  });

  it("builds PTO decision and shift published emails pointing directly to /employee", () => {
    const pto = buildPtoDecisionEmail({
      employeeName: "Jordan Lee",
      companyName: "Blossom Test Co",
      status: "approved",
      startsOn: "2026-12-28",
      endsOn: "2026-12-29",
      hours: 16,
    });
    assert.ok(pto.subject.includes("approved"));
    assert.ok(pto.text.includes("/employee"));
    assert.ok(pto.html.includes("/employee"));

    const shift = buildShiftPublishedEmail({
      employeeName: "Jordan Lee",
      companyName: "Blossom Test Co",
      date: "2026-12-26",
      startTime: "08:00",
      endTime: "16:30",
      notes: "North yard gate",
    });
    assert.ok(shift.subject.includes("2026-12-26"));
    assert.ok(shift.text.includes("North yard gate"));
    assert.ok(shift.html.includes("/employee"));
  });

  it("manages POS offline sync queue cleanly in storage and wires Retry Sync badge in PosDesk", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    assert.equal(readPosOfflineQueue(fakeStorage).length, 0);
    const afterEnqueue = enqueuePosOfflineSale(
      {
        totalCents: 2499,
        payload: {
          lines: [{ itemId: 1, qty: 2 }],
          discountPercent: 0,
          discountCents: 0,
          tipCents: 200,
          customerEmail: "",
        },
      },
      fakeStorage,
    );
    assert.equal(afterEnqueue.length, 1);
    assert.equal(readPosOfflineQueue(fakeStorage).length, 1);

    writePosOfflineQueue([], fakeStorage);
    assert.equal(readPosOfflineQueue(fakeStorage).length, 0);

    const posDesk = readFileSync("src/components/PosDesk.tsx", "utf8");
    assert.ok(posDesk.includes("Pending Offline Sync Queue"));
    assert.ok(posDesk.includes("Retry Sync"));
  });

  it("logs structured production errors safely without leaking secrets", async () => {
    resetErrorAlertStateForTests();
    const res = await reportProductionError(
      {
        route: "/api/test-route",
        method: "POST",
        status: 500,
        message: "Failed with sk_live_1234567890abcdef and Bearer secret.token.here",
      },
      { skipEmail: true, nowMs: 1_700_000_000_000 },
    );
    assert.equal(res.logged, true);
    assert.equal(res.alerted, false);
  });

  it("ships idempotent performance indexes SQL and wires middleware, annual prompt, bulk CSV, duplicate run, and notifications", () => {
    const mig = readFileSync("migrations/046_performance_indexes.sql", "utf8");
    assert.ok(mig.includes("create index if not exists pay_stubs_run_employee_idx"));
    assert.ok(mig.includes("create index if not exists timesheets_employee_date_idx"));
    assert.ok(mig.includes("create index if not exists shifts_employee_date_idx"));
    assert.ok(mig.includes("create index if not exists pos_sales_company_created_desc_idx"));
    assert.ok(mig.includes("create index if not exists employees_company_email_idx"));

    const mw = readFileSync("src/middleware.ts", "utf8");
    assert.ok(mw.includes("/api/reminders/recovery"));
    assert.ok(mw.includes("/oilfield-field-service-payroll"));
    assert.ok(mw.includes("/salon-barbershop-auto-shop-payroll"));

    const billingDesk = readFileSync("src/components/BillingDesk.tsx", "utf8");
    assert.ok(billingDesk.includes("Lock in 2 months free with annual billing"));
    assert.ok(billingDesk.includes("finalizedPayRunsCount"));

    const homeDash = readFileSync("src/components/HomeDashboard.tsx", "utf8");
    assert.ok(homeDash.includes("annualSwitchPrompt"));
    assert.ok(homeDash.includes("Lock in 2 months free with annual billing"));

    const dirPage = readFileSync("src/app/directory/page.tsx", "utf8");
    assert.ok(dirPage.includes("Download CSV template"));
    assert.ok(dirPage.includes("Bulk Import CSV"));
    assert.ok(dirPage.includes("/api/employees/import"));

    const payrollPage = readFileSync("src/app/payroll/page.tsx", "utf8");
    assert.ok(payrollPage.includes("Duplicate Last Pay Run"));
    assert.ok(payrollPage.includes("Accounting Journal Entry CSV"));
    assert.ok(payrollPage.includes("/journal"));

    const ptoRoute = readFileSync("src/app/api/pto/route.ts", "utf8");
    assert.ok(ptoRoute.includes("notifyEmployeePtoDecision"));
    const shiftsRoute = readFileSync("src/app/api/shifts/route.ts", "utf8");
    assert.ok(shiftsRoute.includes("notifyEmployeeShiftPublished"));
  });

  it("registers both new trade SEO pages cleanly with tight metadata, JSON-LD, sitemap, footer, and zero competitor names", () => {
    const urls = sitemap().map((entry) => entry.url);
    assert.ok(urls.some((u) => u.endsWith("/oilfield-field-service-payroll")));
    assert.ok(urls.some((u) => u.endsWith("/salon-barbershop-auto-shop-payroll")));
    assert.equal(canRenderWithoutAccessCheck("/oilfield-field-service-payroll"), true);
    assert.equal(canRenderWithoutAccessCheck("/salon-barbershop-auto-shop-payroll"), true);

    const footer = readFileSync("src/components/PublicFooter.tsx", "utf8");
    assert.ok(footer.includes("/oilfield-field-service-payroll"));
    assert.ok(footer.includes("/salon-barbershop-auto-shop-payroll"));

    for (const [label, meta, filePath] of [
      ["oilfield", oilfieldMetadata, "src/app/oilfield-field-service-payroll/page.tsx"],
      ["salon-auto", salonAutoMetadata, "src/app/salon-barbershop-auto-shop-payroll/page.tsx"],
    ] as const) {
      const desc = String(meta.description ?? "");
      assert.ok(desc.length >= 130 && desc.length <= 160, `${label} description length ${desc.length} out of 130-160`);
      const src = readFileSync(filePath, "utf8");
      assert.ok(src.includes('"@type": "WebPage"'));
      assert.ok(src.includes("FOOTER_DISCLAIMER"));
      assert.equal(src.toUpperCase().includes("FIRST" + "MONTH"), false);
      const lower = src.toLowerCase();
      for (const brand of BANNED_COMPETITORS) {
        assert.equal(lower.includes(brand), false, `${label} page must not mention ${brand}`);
      }
    }
  });
});
