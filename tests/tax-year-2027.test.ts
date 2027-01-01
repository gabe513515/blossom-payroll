import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculatePayrollTax,
  FEDERAL_TAX_TABLES,
  resolveTaxYear,
  SOCIAL_SECURITY_WAGE_BASE,
  socialSecurityWageBaseForYear,
  TAX_YEAR,
  TAX_YEAR_2027_SOURCES,
} from "../src/lib/tax";
import {
  calculatePayrollBenefits,
  capElectiveDeferral,
  capFsa,
  capHsa,
  IRS_LIMITS_2026,
  IRS_LIMITS_2027,
} from "../src/lib/benefits-caps";
import { calculateStateIncomeTax } from "../src/lib/state-tax";
import { calculateDisabilityWithholding, estimateSuta, sutaRuleFor } from "../src/lib/suta";
import { previewPaycheck } from "../src/lib/paycheck-preview";
import { buildPayStubs } from "../src/lib/payroll";
import type { Employee, Timesheet } from "../src/lib/types";

function sampleEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    roleId: null,
    departmentColor: "#14532d",
    id: 1,
    firstName: "Jordan",
    lastName: "Lee",
    role: "Technician",
    departmentId: 1,
    departmentName: "Ops",
    payRate: 40,
    withholdingRate: 0,
    retirementRate: 0,
    payFrequency: "biweekly",
    accessLevel: "staff",
    appRole: "employee",
    phone: "432-555-0100",
    email: "jordan@example.com",
    hireDate: "2026-01-01",
    status: "active",
    workerType: "w2",
    taxState: "TX",
    w4FilingStatus: "single",
    ...overrides,
  };
}

describe("Tax year 2027 engine & 2026 regression", () => {
  it("defaults to tax year 2027 with official IRS & SSA constants and source URLs", () => {
    assert.equal(TAX_YEAR, 2027);
    assert.equal(SOCIAL_SECURITY_WAGE_BASE, 192_300);
    assert.equal(socialSecurityWageBaseForYear(2026), 184_500);
    assert.equal(socialSecurityWageBaseForYear(2027), 192_300);
    assert.equal(FEDERAL_TAX_TABLES[2027].standardDeduction.single, 16_600);
    assert.equal(FEDERAL_TAX_TABLES[2027].standardDeduction.married, 33_200);
    assert.equal(FEDERAL_TAX_TABLES[2027].standardDeduction.head_of_household, 24_925);
    assert.ok(TAX_YEAR_2027_SOURCES.federalInflationAdjustments.startsWith("https://www.irs.gov/"));
    assert.ok(TAX_YEAR_2027_SOURCES.ssaWageBase2027.startsWith("https://www.ssa.gov/"));
  });

  it("keeps 2026 federal withholding, SS cap, and benefit limits completely unchanged (regression)", () => {
    // 2026 standard deductions yield $0 federal tax
    assert.equal(
      calculatePayrollTax({ taxableWages: 16_100 / 26, payFrequency: "biweekly", filingStatus: "single", state: "TX", taxYear: 2026 }).federal,
      0,
    );
    assert.equal(
      calculatePayrollTax({ taxableWages: 32_200 / 26, payFrequency: "biweekly", filingStatus: "married", state: "TX", taxYear: 2026 }).federal,
      0,
    );
    assert.equal(
      calculatePayrollTax({ taxableWages: 24_150 / 26, payFrequency: "biweekly", filingStatus: "head_of_household", state: "TX", taxYear: 2026 }).federal,
      0,
    );

    // 2026 single filer earning $3,000 biweekly ($78,000/yr):
    // Taxable = 78,000 - 16,100 = 61,900
    // Tax = 12,400*0.10 + (50,400-12,400)*0.12 + (61,900-50,400)*0.22 = 1240 + 4560 + 2530 = 8,330 -> /26 = 320.38
    const single2026 = calculatePayrollTax({
      taxableWages: 3_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(single2026.federal, 320.38);

    // 2026 SS cap at $184,500
    const ss2026 = calculatePayrollTax({
      taxableWages: 2_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 184_000,
      taxYear: 2026,
    });
    assert.equal(ss2026.socialSecurity, 31); // 500 * 0.062

    // 2026 benefit caps unchanged
    assert.equal(capElectiveDeferral(30_000, 0, 40, 2026), IRS_LIMITS_2026.elective401k);
    assert.equal(capHsa(5_000, 0, false, 2026), IRS_LIMITS_2026.hsaSelf);
    assert.equal(capHsa(10_000, 0, true, 2026), IRS_LIMITS_2026.hsaFamily);
    assert.equal(capFsa(5_000, 0, 2026), IRS_LIMITS_2026.fsaHealth);
  });

  it("computes exact 2027 federal withholding across filing statuses per IRS Pub. 15-T (2027)", () => {
    // 2027 standard deductions yield $0 federal tax
    assert.equal(
      calculatePayrollTax({ taxableWages: 16_600 / 26, payFrequency: "biweekly", filingStatus: "single", state: "TX", taxYear: 2027 }).federal,
      0,
    );
    assert.equal(
      calculatePayrollTax({ taxableWages: 33_200 / 26, payFrequency: "biweekly", filingStatus: "married", state: "TX", taxYear: 2027 }).federal,
      0,
    );
    assert.equal(
      calculatePayrollTax({ taxableWages: 24_925 / 26, payFrequency: "biweekly", filingStatus: "head_of_household", state: "TX", taxYear: 2027 }).federal,
      0,
    );

    // 2027 single filer earning $3,000 biweekly ($78,000/yr):
    // Taxable = 78,000 - 16,600 = 61,400
    // Tax = 12,800*0.10 + (52,025-12,800)*0.12 + (61,400-52,025)*0.22 = 1280 + 4707 + 2062.50 = 8,049.50 -> /26 = 309.60
    const single2027 = calculatePayrollTax({
      taxableWages: 3_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      taxYear: 2027,
    });
    assert.equal(single2027.federal, 309.6);

    // 2027 married filing jointly earning $5,000 semimonthly ($120,000/yr):
    // Taxable = 120,000 - 33,200 = 86,800
    // Tax = 25,600*0.10 + (86,800-25,600)*0.12 = 2560 + 7344 = 9,904 -> /24 = 412.67
    const married2027 = calculatePayrollTax({
      taxableWages: 5_000,
      payFrequency: "semimonthly",
      filingStatus: "married",
      state: "TX",
      taxYear: 2027,
    });
    assert.equal(married2027.federal, 412.67);

    // 2027 head of household earning $1,500 weekly ($78,000/yr):
    // Taxable = 78,000 - 24,925 = 53,075
    // Tax = 18,250*0.10 + (53,075-18,250)*0.12 = 1825 + 4179 = 6,004 -> /52 = 115.46
    const hoh2027 = calculatePayrollTax({
      taxableWages: 1_500,
      payFrequency: "weekly",
      filingStatus: "head_of_household",
      state: "TX",
      taxYear: 2027,
    });
    assert.equal(hoh2027.federal, 115.46);
  });

  it("caps 2027 Social Security withholding at $192,300", () => {
    // At $184,500 YTD, 2026 is fully capped ($0) while 2027 still has $7,800 room
    const atOldCap2027 = calculatePayrollTax({
      taxableWages: 2_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 184_500,
      taxYear: 2027,
    });
    assert.equal(atOldCap2027.socialSecurity, 124); // 2,000 * 0.062

    // Partial cap at $191,800 YTD -> $500 taxable * 6.2% = $31.00
    const partial2027 = calculatePayrollTax({
      taxableWages: 2_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 191_800,
      taxYear: 2027,
    });
    assert.equal(partial2027.socialSecurity, 31);

    // Fully capped at $192,300
    const capped2027 = calculatePayrollTax({
      taxableWages: 2_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 192_300,
      taxYear: 2027,
    });
    assert.equal(capped2027.socialSecurity, 0);
  });

  it("selects tax year from pay date (check date) across the Dec 31 / Jan 1 boundary", () => {
    assert.equal(resolveTaxYear({ payDate: "2026-12-31" }), 2026);
    assert.equal(resolveTaxYear({ payDate: "2027-01-01" }), 2027);

    // Same wages and same pay period ending 2026-12-27, paid on Dec 31 2026 vs Jan 1 2027
    const dec31 = calculatePayrollTax({
      taxableWages: 3_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      payDate: "2026-12-31",
    });
    const jan1 = calculatePayrollTax({
      taxableWages: 3_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      payDate: "2027-01-01",
    });
    assert.equal(dec31.federal, 320.38);
    assert.equal(jan1.federal, 309.6);

    // buildPayStubs honors payDate across the year boundary even when periodEnd is 2026-12-27
    const emp = sampleEmployee({ payRate: 37.5 }); // 80h * 37.5 = $3,000 biweekly
    const workDates = [
      "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18",
      "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25",
    ];
    const rows: Timesheet[] = workDates.map((workDate, idx) => ({
      id: idx + 1,
      employeeId: 1,
      employeeName: "Jordan Lee",
      role: "Technician",
      departmentName: "Ops",
      laborCost: 300,
      shiftId: null,
      workDate,
      clockIn: "09:00",
      clockOut: "17:00",
      breakMinutes: 0,
      paidHours: 8,
      status: "approved",
      managerNote: "",
      tips: 0,
      payRate: 37.5,
    }));
    const stubs2026 = buildPayStubs([emp], rows, rows, new Set(), "2026-12-27", {
      companyTaxState: "TX",
      payDate: "2026-12-31",
    });
    const stubs2027 = buildPayStubs([emp], rows, rows, new Set(), "2026-12-27", {
      companyTaxState: "TX",
      payDate: "2027-01-01",
    });
    assert.equal(stubs2026[0].federalWithholding, 320.38);
    assert.equal(stubs2027[0].federalWithholding, 309.6);
  });

  it("applies official 2027 401(k), SECURE 2.0 age 60-63 catch-up, HSA, and FSA limits", () => {
    assert.equal(IRS_LIMITS_2027.elective401k, 25_500);
    assert.equal(IRS_LIMITS_2027.catchUp401k, 8_500);
    assert.equal(IRS_LIMITS_2027.superCatchUp401k, 11_750);
    assert.equal(IRS_LIMITS_2027.hsaSelf, 4_500);
    assert.equal(IRS_LIMITS_2027.hsaFamily, 9_000);
    assert.equal(IRS_LIMITS_2027.fsaHealth, 3_500);

    assert.equal(capElectiveDeferral(40_000, 0, 40, 2027), 25_500);
    assert.equal(capElectiveDeferral(40_000, 0, 55, 2027), 34_000);
    assert.equal(capElectiveDeferral(40_000, 0, 61, 2027), 37_250);
    assert.equal(capHsa(10_000, 0, false, 2027), 4_500);
    assert.equal(capHsa(10_000, 0, true, 2027), 9_000);
    assert.equal(capFsa(5_000, 0, 2027), 3_500);

    const ben2027 = calculatePayrollBenefits({
      grossWages: 5_000,
      age: 62,
      familyHsa: false,
      hsaEmployee: 500,
      ytdHsa: 4_200, // 2027 self limit $4,500 -> $300 room
      fsaEmployee: 200,
      ytdFsa: 3_400, // 2027 FSA limit $3,500 -> $100 room
      payDate: "2027-06-15",
    });
    assert.equal(ben2027.hsaEmployeeCapped, 300);
    assert.equal(ben2027.fsaCapped, 100);
  });

  it("applies verified 2027 state income tax, SUTA wage base, and PFML/disability updates while keeping 2026 intact", () => {
    // NC 2026 (4.25%) vs 2027 (3.99%)
    const nc2026 = calculateStateIncomeTax({ state: "NC", annualWages: 62_750, filingStatus: "single", periods: 26, taxYear: 2026 });
    const nc2027 = calculateStateIncomeTax({ state: "NC", annualWages: 62_750, filingStatus: "single", periods: 26, taxYear: 2027 });
    assert.ok(nc2027 < nc2026);
    assert.equal(nc2027, Math.round(((50_000 * 0.0399) / 26) * 100) / 100);

    // OH 2027 flat 2.75% over $26,050
    const oh2027 = calculateStateIncomeTax({ state: "OH", annualWages: 126_050, filingStatus: "single", periods: 12, taxYear: 2027 });
    assert.equal(oh2027, Math.round(((100_000 * 0.0275) / 12) * 100) / 100);

    // SUTA wage bases: CO, CT, NJ, NY, OR updated for 2027, unchanged for 2026
    assert.equal(sutaRuleFor("CO", 2026).wageBase, 27_200);
    assert.equal(sutaRuleFor("CO", 2027).wageBase, 32_100);
    assert.equal(sutaRuleFor("CT", 2027).wageBase, 27_900);
    assert.equal(sutaRuleFor("NJ", 2027).wageBase, 46_400);
    assert.equal(sutaRuleFor("NY", 2026).wageBase, 12_800);
    assert.equal(sutaRuleFor("NY", 2027).wageBase, 18_600);
    assert.equal(sutaRuleFor("OR", 2027).wageBase, 58_600);
    assert.equal(estimateSuta([{ employeeId: 1, grossPay: 20_000, ytdGrossBefore: 0 }], 2.7, "NY", 2027).taxableWages, 18_600);

    // Disability / PFML updates for 2027
    const nyPfl2027 = calculateDisabilityWithholding({ state: "NY", wages: 120_000, ytdWages: 0, taxYear: 2027 });
    assert.equal(nyPfl2027.pfml, 451.81); // 99,958 * 0.00452 = 451.81
    const nj2027 = calculateDisabilityWithholding({ state: "NJ", wages: 10_000, ytdWages: 175_000, taxYear: 2027 });
    assert.equal(nj2027.sdi, Math.round(2_100 * 0.0019 * 100) / 100);
    const wa2027 = calculateDisabilityWithholding({ state: "WA", wages: 10_000, ytdWages: 0, taxYear: 2027 });
    assert.equal(wa2027.pfml, 84.84); // 10,000 * 0.008484
  });

  it("defaults /calculator previewPaycheck to 2027 and allows switching to 2026", () => {
    const def = previewPaycheck({ payType: "salary", annualSalary: 78_000, payFrequency: "biweekly", filingStatus: "single" });
    assert.equal(def.taxYear, 2027);
    assert.equal(def.socialSecurityWageBase, 192_300);
    assert.equal(def.federal, 309.6);

    const prev2026 = previewPaycheck({
      payType: "salary",
      annualSalary: 78_000,
      payFrequency: "biweekly",
      filingStatus: "single",
      taxYear: 2026,
    });
    assert.equal(prev2026.taxYear, 2026);
    assert.equal(prev2026.socialSecurityWageBase, 184_500);
    assert.equal(prev2026.federal, 320.38);
  });
});
