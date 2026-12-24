import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { defaultHoursForFrequency, previewPaycheck } from "../src/lib/paycheck-preview";
import { calculatePayrollTax } from "../src/lib/tax";
import {
  buildHandoffRequest,
  MID_YEAR_HANDOFF_CHECKLIST,
  quarterBoundaryNote,
  quarterOf,
} from "../src/lib/switch-handoff";

const read = (rel: string) => readFile(path.join(process.cwd(), rel), "utf8");

describe("Live 2026 Texas paycheck preview", () => {
  it("matches the payroll tax engine for an hourly biweekly paycheck", () => {
    const r = previewPaycheck({
      payType: "hourly",
      hourlyRate: 18,
      hours: 80,
      payFrequency: "biweekly",
      filingStatus: "single",
    });
    const tax = calculatePayrollTax({ taxableWages: 1440, payFrequency: "biweekly", filingStatus: "single", state: "TX" });
    assert.equal(r.grossPay, 1440);
    assert.equal(r.federal, tax.federal);
    assert.equal(r.socialSecurity, 89.28);
    assert.equal(r.medicare, 20.88);
    assert.equal(r.state, 0);
    assert.equal(r.additionalMedicare, 0);
    assert.equal(r.netPay, Math.round((1440 - tax.total) * 100) / 100);
    assert.equal(r.employerSocialSecurity, 89.28);
    assert.equal(r.employerMedicare, 20.88);
    assert.equal(r.futa, 8.64);
    assert.equal(r.suta, 38.88);
    assert.equal(r.totalEmployerCost, Math.round((1440 + r.employerTaxes) * 100) / 100);
  });

  it("splits salaried pay by pay frequency", () => {
    const monthly = previewPaycheck({ payType: "salary", annualSalary: 52000, payFrequency: "monthly", filingStatus: "married" });
    const semi = previewPaycheck({ payType: "salary", annualSalary: 52000, payFrequency: "semimonthly", filingStatus: "married" });
    const weekly = previewPaycheck({ payType: "salary", annualSalary: 52000, payFrequency: "weekly", filingStatus: "married" });
    assert.equal(monthly.grossPay, Math.round((52000 / 12) * 100) / 100);
    assert.equal(semi.grossPay, Math.round((52000 / 24) * 100) / 100);
    assert.equal(weekly.grossPay, 1000);
    assert.equal(defaultHoursForFrequency("weekly"), 40);
    assert.equal(defaultHoursForFrequency("biweekly"), 80);
  });

  it("pays hourly overtime at 1.5x after 40 hours a week", () => {
    const r = previewPaycheck({ payType: "hourly", hourlyRate: 20, hours: 90, payFrequency: "biweekly", filingStatus: "single" });
    assert.equal(r.regularHours, 80);
    assert.equal(r.overtimeHours, 10);
    assert.equal(r.grossPay, 1600 + 300);
  });

  it("applies the Social Security wage cap and stops SUTA/FUTA after prior YTD wages", () => {
    const r = previewPaycheck({
      payType: "salary",
      annualSalary: 240000,
      payFrequency: "monthly",
      filingStatus: "single",
      priorYtdWages: 185000,
    });
    assert.equal(r.grossPay, 20000);
    assert.equal(r.socialSecurity, 0);
    assert.equal(r.employerSocialSecurity, 0);
    assert.equal(r.suta, 0);
    assert.equal(r.futa, 0);
    assert.equal(r.ytdGross, 205000);
  });

  it("withholds 0.9% Additional Medicare only on wages above $200,000 YTD", () => {
    const r = previewPaycheck({
      payType: "salary",
      annualSalary: 240000,
      payFrequency: "monthly",
      filingStatus: "single",
      priorYtdWages: 195000,
    });
    // 195,000 + 20,000 = 215,000, so 15,000 is above the threshold.
    assert.equal(r.additionalMedicare, 135);
    const partial = previewPaycheck({
      payType: "hourly",
      hourlyRate: 10,
      hours: 40,
      payFrequency: "weekly",
      filingStatus: "single",
      priorYtdWages: 184000,
    });
    // The $400 check is fully under the $184,500 cap: 400 x 6.2% = 24.80.
    assert.equal(partial.socialSecurity, 24.8);
  });

  it("treats blank or negative inputs as zero", () => {
    const r = previewPaycheck({ payType: "hourly", hourlyRate: -5, hours: Number.NaN, payFrequency: "weekly", filingStatus: "single" });
    assert.equal(r.grossPay, 0);
    assert.equal(r.netPay, 0);
  });

  it("puts the preview on /calculator and links it from the homepage", async () => {
    const calc = await read("src/app/calculator/page.tsx");
    assert.match(calc, /id="paycheck-preview"/);
    assert.match(calc, /<PaycheckPreviewCalculator \/>/);
    const home = await read("src/components/LandingPage.tsx");
    assert.match(home, /\/calculator#paycheck-preview/);
  });
});

describe("Mid-year switch and YTD handoff", () => {
  it("has the four mid-year handoff checklist items", () => {
    assert.equal(MID_YEAR_HANDOFF_CHECKLIST.length, 4);
    const text = MID_YEAR_HANDOFF_CHECKLIST.map((i) => i.title + " " + i.detail).join(" ");
    assert.match(text, /Final pay date/);
    assert.match(text, /Year-to-date gross and tax totals/);
    assert.match(text, /941/);
    assert.match(text, /C-3/);
    assert.match(text, /W-4 and direct deposit/);
  });

  it("finds the quarter for a payday", () => {
    assert.equal(quarterOf("2026-07-01")?.label, "Q3 2026");
    assert.equal(quarterOf("2026-12-31")?.quarter, 4);
    assert.equal(quarterOf("2026-02-30"), null);
    assert.equal(quarterOf("soon"), null);
  });

  it("explains clean quarter starts and mid-quarter switches", () => {
    assert.match(quarterBoundaryNote("2027-01-01"), /split cleanly/);
    assert.match(quarterBoundaryNote("2026-11-13"), /inside Q4 2026/);
    assert.equal(quarterBoundaryNote(""), "");
  });

  it("builds a ready-to-send handoff request with the company and first payday", () => {
    const req = buildHandoffRequest({ companyName: "Basin Auto Repair", firstPayday: "2026-07-03", lastPriorPayday: "2026-06-26" });
    assert.match(req.subject, /Basin Auto Repair/);
    assert.match(req.body, /July 3, 2026/);
    assert.match(req.body, /June 26, 2026/);
    assert.match(req.body, /Gross wages paid year to date/);
    assert.match(req.body, /Form 941/);
    assert.match(req.body, /C-3/);
    assert.doesNotMatch(req.body, /—/);
    const blank = buildHandoffRequest({ companyName: "", firstPayday: "" });
    assert.match(blank.body, /\[Company name\]/);
    assert.match(blank.body, /\[first payday\]/);
  });

  it("adds the handoff section and migration form to /switch, wired to /api/leads", async () => {
    const page = await read("src/app/switch/page.tsx");
    assert.match(page, /<MidYearHandoff \/>/);
    assert.match(page, /<MigrationRequestForm \/>/);
    const comp = await read("src/components/MidYearHandoff.tsx");
    assert.match(comp, /fetch\("\/api\/leads"/);
    assert.match(comp, /432-994-5563/);
  });

  it("keeps new public files free of the private promo code and em dashes", async () => {
    for (const rel of [
      "src/lib/paycheck-preview.ts",
      "src/lib/switch-handoff.ts",
      "src/components/PaycheckPreviewCalculator.tsx",
      "src/components/MidYearHandoff.tsx",
      "src/app/calculator/page.tsx",
      "src/app/switch/page.tsx",
    ]) {
      const src = await read(rel);
      assert.doesNotMatch(src.toUpperCase(), /FIRSTMONTH/, rel);
      assert.doesNotMatch(src, /—/, rel);
    }
  });
});
