import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateGarnishments, ccpaCapPercent } from "../src/lib/garnishments";
import { calculatePayrollTax } from "../src/lib/tax";
import { calculateStateIncomeTax, ALL_STATE_CODES } from "../src/lib/state-tax";
import { estimateSuta, calculateDisabilityWithholding, SUTA_RULES } from "../src/lib/suta";
import { laborProfileFor, tipMakeupPay } from "../src/lib/state-labor";
import { splitOvertimeHours } from "../src/lib/payroll";
import { encryptSecret, decryptSecret, encryptBytes, decryptBytes } from "../src/lib/crypto-secret";
import { trustedClientAddress, rateLimit } from "../src/lib/rate-limit";
import { assertSameOrigin } from "../src/lib/csrf";
import { capElectiveDeferral, IRS_LIMITS_2026, IRS_LIMITS_2027 } from "../src/lib/benefits-caps";
import { buildSimplePdf } from "../src/lib/pdf";
import { w2Pdf } from "../src/lib/tax-forms-pdf";
import { sickLeaveRuleFor, accrueSickLeave } from "../src/lib/sick-leave";
import { supplementalFederalTax } from "../src/lib/payroll-extras";
import { retentionLockUntil, IRS_RETENTION_YEARS } from "../src/lib/retention";
import { contentSecurityPolicy } from "../src/lib/csp";
import { sql } from "../src/lib/db";
import { HttpError } from "../src/lib/validate";

describe("December 27 audit readiness", () => {
  it("covers all 50 states plus DC in the tax and SUTA tables", () => {
    assert.equal(ALL_STATE_CODES.length, 51);
    assert.equal(Object.keys(SUTA_RULES).length, 51);
    assert.equal(calculateStateIncomeTax({ state: "TX", annualWages: 80000, periods: 26 }), 0);
    assert.ok(calculateStateIncomeTax({ state: "CA", annualWages: 80000, filingStatus: "single", periods: 26 }) > 0);
    assert.ok(calculateStateIncomeTax({ state: "NY", annualWages: 80000, filingStatus: "single", periods: 26 }) > 0);
  });

  it("withholds NYC local tax and California SDI", () => {
    const nyc = calculatePayrollTax({
      taxableWages: 2000,
      payFrequency: "biweekly",
      state: "NY",
      locality: "nyc",
      filingStatus: "single",
    });
    assert.ok((nyc.local ?? 0) > 0);
    const ca = calculateDisabilityWithholding({ state: "CA", wages: 2000 });
    assert.ok(ca.sdi > 0);
    const tax = calculatePayrollTax({ taxableWages: 2000, payFrequency: "biweekly", state: "CA" });
    assert.ok((tax.sdi ?? 0) > 0);
  });

  it("estimates SUTA for California with the state wage base", () => {
    const estimate = estimateSuta(
      [{ employeeId: 1, workerType: "w2", grossPay: 2000, ytdGrossBefore: 0 }],
      null,
      "CA",
    );
    assert.equal(estimate.wageBase, 7000);
    assert.ok(estimate.estimatedTax > 0);
  });

  it("applies California daily overtime and double time", () => {
    const profile = laborProfileFor("CA");
    assert.equal(profile.dailyOtHours, 8);
    assert.equal(profile.dailyDtHours, 12);
    const split = splitOvertimeHours(
      [{ date: "2026-12-21", hours: 13 }],
      [],
      { weeklyHours: 40, dailyHours: 8, dailyDoubleHours: 12, seventhDayOt: true },
    );
    assert.equal(split.regularHours, 8);
    assert.equal(split.overtimeHours, 4);
    assert.equal(split.doubleTimeHours, 1);
  });

  it("makes up tipped wages to the state minimum when tips fall short", () => {
    const makeup = tipMakeupPay({ hours: 10, cashWage: 2.13, tips: 10, state: "TX", minimumWage: 7.25 });
    assert.ok(makeup > 0);
  });

  it("caps child support and creditor garnishments under CCPA rules", () => {
    assert.equal(ccpaCapPercent({ kind: "creditor", supportingOthers: false, arrearsOver12Weeks: false }), 0.25);
    assert.equal(ccpaCapPercent({ kind: "child_support", supportingOthers: false, arrearsOver12Weeks: true }), 0.65);
    const applied = calculateGarnishments(
      [
        {
          id: 1,
          employeeId: 1,
          kind: "child_support",
          caseId: "IWO-1",
          payee: "SDU",
          amount: 400,
          percent: 0,
          priority: 20,
          supportingOthers: false,
          arrearsOver12Weeks: false,
          remainingBalance: null,
          active: true,
        },
      ],
      1000,
    );
    assert.equal(applied[0].amount, 400);
  });

  it("round-trips versioned secrets and encrypted document bytes", () => {
    const encrypted = encryptSecret("12-3456789");
    assert.equal(encrypted.startsWith("enc:v1:"), true);
    assert.equal(decryptSecret(encrypted), "12-3456789");
    const blob = encryptBytes(Buffer.from("%PDF-1.4 test"));
    assert.equal(decryptBytes(blob).toString("utf8").startsWith("%PDF"), true);
  });

  it("reads Cloudflare connecting IP addresses", () => {
    const request = new Request("https://blossompayroll.com/api/health", {
      headers: { "cf-connecting-ip": "203.0.113.10", "x-forwarded-for": "198.51.100.1, 192.0.2.1" },
    });
    assert.equal(trustedClientAddress(request), "203.0.113.10");
  });

  it("atomically rate-limits a key", async () => {
    const key = `audit-${Date.now()}`;
    assert.equal(await rateLimit(key, 2, 60_000), true);
    assert.equal(await rateLimit(key, 2, 60_000), true);
    assert.equal(await rateLimit(key, 2, 60_000), false);
  });

  it("rejects cross-origin mutations in the shared CSRF guard", () => {
    const request = new Request("https://blossompayroll.com/api/payroll/run", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "blossompayroll.com" },
    });
    assert.throws(() => assertSameOrigin(request), HttpError);
  });

  it("enforces 401(k) elective deferral caps and 22% supplemental withholding", () => {
    assert.equal(capElectiveDeferral(30_000, 0), IRS_LIMITS_2027.elective401k);
    assert.equal(capElectiveDeferral(30_000, 0, 40, 2026), IRS_LIMITS_2026.elective401k);
    assert.equal(supplementalFederalTax(1000, true, 80), 220);
  });

  it("builds print-ready W-2 PDFs without third-party libraries", () => {
    const pdf = w2Pdf({
      year: 2026,
      employerName: "Basin Coffee",
      ein: "123456789",
      employeeName: "Ada Lovelace",
      wages: 1000,
      federal: 80,
      socialSecurity: 62,
      medicare: 14.5,
      state: 0,
      stateCode: "TX",
    });
    assert.equal(pdf.subarray(0, 5).toString("utf8"), "%PDF-");
    assert.equal(buildSimplePdf({ title: "Test", lines: ["One"] }).subarray(0, 4).toString("utf8"), "%PDF");
  });

  it("accrues statutory sick leave and locks IRS records for 4 years", () => {
    const rule = sickLeaveRuleFor("CA");
    assert.ok(rule);
    assert.ok(accrueSickLeave(30, 0, rule!) > 0);
    assert.equal(IRS_RETENTION_YEARS, 4);
    assert.ok(retentionLockUntil(new Date("2026-01-01T00:00:00.000Z")).getUTCFullYear() === 2030);
  });

  it("issues a CSP without unsafe-eval", () => {
    const csp = contentSecurityPolicy("abc");
    assert.equal(csp.includes("unsafe-eval"), false);
    assert.equal(csp.includes("nonce-abc"), true);
  });

  it("keeps audit_log append-only", async () => {
    await sql(
      `insert into audit_log (company_id, actor_sub, actor_email, action, entity_type, entity_id)
       values (1, 'test', 'audit@example.com', 'test', 'audit', '1')`,
    );
    await assert.rejects(() => sql("update audit_log set action = 'changed' where actor_email = 'audit@example.com'"));
  });
});
