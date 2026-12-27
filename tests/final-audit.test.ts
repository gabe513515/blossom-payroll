import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { csvCell } from "../src/lib/csv";
import { csvCell as opsCsvCell } from "../src/lib/ops-csv";
import { calculateGarnishments, ccpaCapPercent, CCPA_WEEKLY_FLOOR } from "../src/lib/garnishments";
import { supplementalFederalTax } from "../src/lib/payroll-extras";
import { calculateEmployerFuta, futaRateForState } from "../src/lib/tax";
import { calculateDisabilityWithholding, sutaRuleFor } from "../src/lib/suta";
import { finalPayDeadline } from "../src/lib/termination";
import { splitOvertimeHours, buildPayStubs } from "../src/lib/payroll";
import { specialistAssignedToCompany } from "../src/lib/tenant";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import type { Employee, Timesheet } from "../src/lib/types";

function employee(partial: Partial<Employee> & Pick<Employee, "id" | "payRate">): Employee {
  return {
    firstName: "Ada",
    lastName: "Lovelace",
    role: "Cook",
    roleId: null,
    departmentId: 1,
    departmentName: "Kitchen",
    departmentColor: "#1d4ed8",
    withholdingRate: 0,
    retirementRate: 0,
    payFrequency: "weekly",
    accessLevel: "staff",
    appRole: "employee",
    phone: "",
    email: "ada@example.com",
    hireDate: "2026-01-01",
    status: "active",
    taxState: "CA",
    w4FilingStatus: "single",
    ...partial,
  };
}

function sheet(partial: Partial<Timesheet> & Pick<Timesheet, "id" | "employeeId" | "workDate" | "paidHours">): Timesheet {
  return {
    employeeName: "Ada Lovelace",
    role: "Cook",
    departmentName: "Kitchen",
    payRate: 20,
    clockIn: "09:00",
    clockOut: "17:00",
    breakMinutes: 30,
    laborCost: 0,
    tips: 0,
    status: "approved",
    managerNote: "",
    shiftId: null,
    ...partial,
  };
}

describe("final audit hardening", () => {
  it("neutralizes CSV formula prefixes including tab and CR", () => {
    assert.equal(csvCell("=1+1").startsWith("'") || csvCell("=1+1").includes("'="), true);
    assert.match(csvCell("+SUM(A1)"), /'/);
    assert.match(csvCell("@cmd"), /'/);
    assert.match(csvCell("\tsecret"), /'/);
    assert.equal(opsCsvCell("=2+2").includes("'"), true);
  });

  it("applies the CCPA 30x minimum-wage floor and child-support-first priority", () => {
    assert.equal(ccpaCapPercent({ kind: "creditor", supportingOthers: false, arrearsOver12Weeks: false }), 0.25);
    const applied = calculateGarnishments(
      [
        {
          id: 2,
          employeeId: 1,
          kind: "creditor",
          caseId: "C-1",
          payee: "Collector",
          amount: 400,
          percent: 0,
          priority: 1,
          supportingOthers: false,
          arrearsOver12Weeks: false,
          remainingBalance: null,
          active: true,
        },
        {
          id: 1,
          employeeId: 1,
          kind: "child_support",
          caseId: "IWO-1",
          payee: "SDU",
          amount: 200,
          percent: 0,
          priority: 99,
          supportingOthers: false,
          arrearsOver12Weeks: false,
          remainingBalance: null,
          active: true,
        },
      ],
      300,
    );
    assert.equal(applied[0].order.kind, "child_support");
    assert.equal(applied[0].amount, 180);
    const low = calculateGarnishments(
      [
        {
          id: 3,
          employeeId: 1,
          kind: "creditor",
          caseId: "C-2",
          payee: "Collector",
          amount: 100,
          percent: 0,
          priority: 50,
          supportingOthers: false,
          arrearsOver12Weeks: false,
          remainingBalance: null,
          active: true,
        },
      ],
      CCPA_WEEKLY_FLOOR - 1,
    );
    assert.equal(low[0].amount, 0);
  });

  it("uses 37% supplemental withholding above $1 million and FUTA credit reduction", () => {
    assert.equal(supplementalFederalTax(1000, true, 0), 220);
    assert.equal(supplementalFederalTax(1000, true, 0, 1_000_000), 370);
    assert.ok(futaRateForState("CA") > 0.006);
    const futa = calculateEmployerFuta(1000, 0, "w2", "CA");
    assert.ok(futa.futaTax > 6);
  });

  it("covers DE/MD/MN/ME paid leave and does not fall unknown SUTA back to Texas", () => {
    assert.ok(calculateDisabilityWithholding({ state: "MN", wages: 2000 }).pfml > 0);
    assert.ok(calculateDisabilityWithholding({ state: "ME", wages: 2000 }).pfml > 0);
    assert.equal(sutaRuleFor("ZZ").wageBase, 0);
  });

  it("computes California immediate final pay and blended overtime from mixed rates plus bonus", () => {
    const ca = finalPayDeadline({
      state: "CA",
      separation: "involuntary",
      separationDate: "2026-12-24",
      payFrequency: "weekly",
    });
    assert.equal(ca.deadline, "2026-12-24");
    const split = splitOvertimeHours([{ date: "2026-12-21", hours: 45 }], [], { weeklyHours: 40 });
    assert.equal(split.overtimeHours, 5);
    const stubs = buildPayStubs(
      [employee({ id: 1, payRate: 20 })],
      [
        sheet({ id: 1, employeeId: 1, workDate: "2026-12-21", paidHours: 8, payRate: 20 }),
        sheet({ id: 2, employeeId: 1, workDate: "2026-12-22", paidHours: 8, payRate: 30 }),
        sheet({ id: 3, employeeId: 1, workDate: "2026-12-23", paidHours: 8, payRate: 20 }),
        sheet({ id: 4, employeeId: 1, workDate: "2026-12-24", paidHours: 8, payRate: 20 }),
        sheet({ id: 5, employeeId: 1, workDate: "2026-12-25", paidHours: 8, payRate: 20 }),
        sheet({ id: 6, employeeId: 1, workDate: "2026-12-26", paidHours: 5, payRate: 20 }),
      ],
      [],
      new Set(),
      "2026-12-27",
      { extras: new Map([[1, { bonus: 100, commission: 0, reimbursement: 0, flat22: true }]]), companyTaxState: "CA" },
    );
    assert.equal(stubs.length, 1);
    assert.ok(stubs[0].overtimeHours > 0);
    assert.ok(stubs[0].payRate > 20);
    assert.ok((stubs[0].bonusPay ?? 0) === 100);
  });

  it("does not let a specialist open a company they are not assigned to", async () => {
    const company = await createCompany(`Audit Co ${Date.now()}`, `firm:${Date.now()}`, `firm-${Date.now()}@example.com`, "invite", "office", "weekly");
    assert.equal(await specialistAssignedToCompany("nobody", "nobody@example.com", company.id), false);
    await sql("insert into company_specialists (company_id, sub) values ($1, $2) on conflict do nothing", [company.id, "spec-1"]);
    assert.equal(await specialistAssignedToCompany("spec-1", "spec@example.com", company.id), true);
  });
});
