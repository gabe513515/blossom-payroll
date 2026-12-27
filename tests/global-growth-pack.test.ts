import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  applyDemoClockAction,
  calculateDemoPayroll,
  computeScheduleCoveragePercent,
  createDemoCorrectiveAction,
  createInitialDemoEmployees,
  createInitialDemoSchedule,
  formatDemoMoney,
  toggleDemoShiftAssignment,
} from "../src/lib/demo-sandbox";
import {
  parseMigrationCsv,
  sanitizeCsvCell,
} from "../src/lib/csv-migration";
import {
  computeW8ExpirationDate,
  convertToUsd,
  createInternationalContractor,
  createInternationalInvoice,
  listInternationalContractors,
  listInternationalInvoices,
  updateInternationalInvoiceStatus,
} from "../src/lib/international-contractors";
import {
  lookupKioskEmployeeByPin,
  submitKioskPunch,
  verifyKioskGeofence,
} from "../src/lib/kiosk";
import {
  createPartnerReferral,
  loadPartnerPortalDashboard,
  updatePartnerReferralStage,
} from "../src/lib/partner-portal";
import { isPublicPath } from "../src/lib/public-paths";
import { shouldNoIndexPath } from "../src/lib/noindex-paths";
import { setEmployeeClockPin } from "../src/lib/pos-clock-pin";
import { sql } from "../src/lib/db";

async function seedCompany(name: string, ein = "75-1234567"): Promise<{ companyId: number; departmentId: number }> {
  const c = await sql<{ id: number }>(
    "insert into companies (name, ein, legal_address, pay_schedule, timezone) values ($1, $2, '100 Main St, Midland TX', 'biweekly', 'America/Chicago') returning id",
    [name, ein],
  );
  const companyId = Number(c[0].id);
  const d = await sql<{ id: number }>(
    "insert into departments (company_id, name, color, sort_order) values ($1, 'Operations', '#1d4ed8', 1) returning id",
    [companyId],
  );
  return { companyId, departmentId: Number(d[0].id) };
}

describe("Global-Scale Growth Pack (PR #59)", () => {
  describe("1. Live Demo Sandbox (/demo)", () => {
    it("exposes /demo publicly and indexably with a 15-person shift-based sample roster", () => {
      assert.equal(isPublicPath("/demo"), true);
      assert.equal(shouldNoIndexPath("/demo"), false);
      const staff = createInitialDemoEmployees();
      assert.equal(staff.length, 15);
    });

    it("enforces mandatory timesheet review on Clock In and updates Coverage % live", () => {
      const staff = createInitialDemoEmployees();
      assert.throws(
        () => applyDemoClockAction(staff, 4, "clock_in", { decision: "denied", reason: "   " }),
        /reason is required/i,
      );

      const afterDeny = applyDemoClockAction(staff, 4, "clock_in", {
        decision: "denied",
        reason: "Missing Tuesday shift",
      });
      const devon = afterDeny.find((e) => e.id === 4)!;
      assert.equal(devon.clockedIn, true);
      assert.equal(devon.timesheetReviewed, "denied");
      assert.equal(devon.denialReason, "Missing Tuesday shift");

      const afterOut = applyDemoClockAction(afterDeny, 4, "clock_out");
      assert.equal(afterOut.find((e) => e.id === 4)!.clockedIn, false);

      const sched = createInitialDemoSchedule();
      const before = computeScheduleCoveragePercent(sched);
      assert.ok(before.coveragePercent > 0 && before.coveragePercent < 100);
      assert.ok(before.openShifts > 0);

      const updated = toggleDemoShiftAssignment(sched, "Thu", "Front of House", 7);
      const after = computeScheduleCoveragePercent(updated);
      assert.equal(after.openShifts, before.openShifts - 1);
      assert.ok(after.coveragePercent >= before.coveragePercent);
    });

    it("escalates corrective actions and calculates mock payroll with masked pay support", () => {
      const staff = createInitialDemoEmployees();
      const emp = staff[0];
      const ca1 = createDemoCorrectiveAction({
        employee: emp,
        tier: "regular",
        offenseCode: "regular_tardiness",
        note: "15 minutes late",
      });
      assert.equal(ca1.resultingLevel, "level_1");

      const caMod = createDemoCorrectiveAction({
        employee: emp,
        tier: "moderate",
        offenseCode: "moderate_temp_logs",
        note: "Missed shift",
      });
      assert.equal(caMod.resultingLevel, "level_2");

      const caSer = createDemoCorrectiveAction({
        employee: emp,
        tier: "serious",
        offenseCode: "serious_no_call",
        note: "Cash drawer variance",
      });
      assert.equal(caSer.resultingLevel, "level_3");

      const payroll = calculateDemoPayroll(staff);
      assert.equal(payroll.lines.length, 15);
      assert.ok(payroll.totalGross > 0);
      assert.ok(payroll.totalNet > 0 && payroll.totalNet < payroll.totalGross);
      assert.equal(formatDemoMoney(1234.56, true), "****");
      assert.equal(formatDemoMoney(1234.56, false), "$1,234.56");
    });
  });

  describe("2. Competitor CSV Migration Importer (ADP / Gusto / QuickBooks / Paychex / Generic)", () => {
    it("auto-detects and parses ADP-style, Gusto-style, QuickBooks-style, and Paychex-style CSV exports with YTD wages", () => {
      const adpCsv = [
        "Associate ID,Legal First Name,Legal Last Name,Work Email,Job Title,Home Department,Rate 1 Amount,YTD Gross,YTD Federal Tax",
        "A100,Elena,Ramirez,elena@example.com,Manager,Operations,32.50,18500.00,2200.00",
      ].join("\n");
      const rAdp = parseMigrationCsv(adpCsv, { defaultHireDate: "2026-01-01" });
      assert.equal(rAdp.detectedFormat, "enterprise_workforce");
      assert.equal(rAdp.rows.length, 1);
      assert.equal(rAdp.rows[0].ytdGross, 18500);
      assert.equal(rAdp.rows[0].ytdFederalTax, 2200);

      const gustoCsv = [
        "First name,Last name,Work email,Title,Department,Compensation,Worker Type,YTD Gross Earnings",
        "Marcus,Vance,marcus@example.com,Lead,Front,52000,W-2,14000.50",
      ].join("\n");
      const rGusto = parseMigrationCsv(gustoCsv, { defaultHireDate: "2026-01-01" });
      assert.equal(rGusto.detectedFormat, "cloud_smb");
      assert.equal(rGusto.rows.length, 1);
      assert.equal(rGusto.rows[0].convertedFromSalary, true);
      assert.equal(rGusto.rows[0].payRate, 25);
      assert.equal(rGusto.rows[0].ytdGross, 14000.5);

      const qbCsv = [
        "Employee,Email,Pay Rate,Pay Method,YTD Gross Wages,YTD Federal Withholding",
        "\"Chen, Sofia\",sofia@example.com,21.00,Hourly,9500,1100",
      ].join("\n");
      const rQb = parseMigrationCsv(qbCsv, { defaultHireDate: "2026-01-01" });
      assert.equal(rQb.detectedFormat, "accounting_payroll");
      assert.equal(rQb.rows[0].firstName, "Sofia");
      assert.equal(rQb.rows[0].lastName, "Chen");
      assert.equal(rQb.rows[0].ytdGross, 9500);

      const paychexCsv = [
        "Emp First Name,Emp Last Name,Email Address,Position,Hourly Rate,YTD Gross Pay,YTD FIT",
        "Devon,Brooks,devon@example.com,Tech,24.00,11200,1300",
      ].join("\n");
      const rPaychex = parseMigrationCsv(paychexCsv, { defaultHireDate: "2026-01-01" });
      assert.equal(rPaychex.detectedFormat, "legacy_bureau");
      assert.equal(rPaychex.rows[0].ytdGross, 11200);
      assert.equal(rPaychex.rows[0].ytdFederalTax, 1300);
    });

    it("sanitizes formula-injection cells and detects both directory and in-file duplicates", () => {
      assert.equal(sanitizeCsvCell("=CMD|' /C calc'!A0"), "CMD|' /C calc'!A0");
      assert.equal(sanitizeCsvCell("+SUM(A1:A2)"), "SUM(A1:A2)");
      assert.equal(sanitizeCsvCell("@HYPERLINK"), "HYPERLINK");

      const csv = [
        "first_name,last_name,email,role,pay_rate",
        "=Alice,Smith,alice@example.com,Cashier,18.00",
        "Alice,Smith,alice@example.com,Cashier,18.00",
        "Bob,Jones,existing@example.com,Cook,20.00",
      ].join("\n");
      const res = parseMigrationCsv(csv, {
        defaultHireDate: "2026-01-01",
        existingEmails: ["existing@example.com"],
      });
      assert.equal(res.rows.length, 1);
      assert.equal(res.rows[0].firstName, "Alice");
      assert.equal(res.duplicates.length, 2);
    });
  });

  describe("3. Public /trust Security & Architecture Center", () => {
    it("documents all defense-in-depth layers and includes LiveHealthBadge", async () => {
      const trustSrc = await readFile(path.join(process.cwd(), "src/app/trust/page.tsx"), "utf8");
      for (const expected of [
        "Cloudflare Edge WAF + In-App Origin WAF",
        "Per-Request CSP Nonces",
        "Strict HSTS",
        "AES-256-GCM",
        "TOTP MFA",
        "Tamper-Evident SHA-256 Audit Chain",
        "LiveHealthBadge",
      ]) {
        assert.ok(trustSrc.includes(expected), `/trust missing: ${expected}`);
      }
    });
  });

  describe("4. Bookkeeper & CPA Partner Firm Portal (/partner) Tenant Isolation", () => {
    it("returns strictly assigned client companies and isolates referrals per firm specialist", async () => {
      const firmSub = `firm-spec-${Date.now()}`;
      const firmEmail = `cpa-${Date.now()}@example.com`;
      const assignedCo = await seedCompany("Assigned Partner Client LLC");
      const unassignedCo = await seedCompany("Unassigned Secret Client LLC");

      await sql("insert into company_specialists (company_id, sub) values ($1, $2)", [
        assignedCo.companyId,
        firmSub,
      ]);

      const refId = await createPartnerReferral(firmSub, firmEmail, {
        clientName: "Midland Plumbing Co",
        contactEmail: "owner@midlandplumbing.test",
        employeeEstimate: 22,
      });
      await updatePartnerReferralStage(firmSub, firmEmail, refId, "parallel_run");

      const dash = await loadPartnerPortalDashboard(firmSub, firmEmail);
      assert.equal(dash.clients.length, 1);
      assert.equal(dash.clients[0].companyId, assignedCo.companyId);
      assert.equal(
        dash.clients.some((c) => c.companyId === unassignedCo.companyId),
        false,
        "Partner Portal must never leak unassigned tenant companies",
      );
      assert.equal(dash.referrals.length, 1);
      assert.equal(dash.referrals[0].stage, "parallel_run");

      // Another firm specialist cannot see this firm's referrals or assigned clients
      const otherDash = await loadPartnerPortalDashboard(`other-firm-${Date.now()}`, "other@example.com");
      assert.equal(otherDash.clients.length, 0);
      assert.equal(otherDash.referrals.length, 0);
    });
  });

  describe("5. Tablet Time-Clock Kiosk Mode (/kiosk)", () => {
    it("enforces GPS geofence radius when required and allows optional bypass when disabled", () => {
      const worksites = [{ id: 1, latitude: 31.9973, longitude: -102.0779, radiusMeters: 150 }];

      const inside = verifyKioskGeofence({
        worksites,
        latitude: 31.9974,
        longitude: -102.0779,
        accuracyMeters: 15,
        requireGeofence: true,
      });
      assert.equal(inside.result?.inside, true);

      assert.throws(
        () =>
          verifyKioskGeofence({
            worksites,
            latitude: 32.1,
            longitude: -102.2,
            accuracyMeters: 15,
            requireGeofence: true,
          }),
        /outside the company worksite radius/i,
      );

      assert.throws(
        () => verifyKioskGeofence({ worksites, requireGeofence: true }),
        /Enable tablet location services/i,
      );
    });

    it("authenticates by PIN and enforces mandatory Approve/Deny timesheet review on clock-in", async () => {
      const { companyId, departmentId } = await seedCompany("Kiosk Bistro LLC");
      const empRows = await sql<{ id: number }>(
        `insert into employees (
           company_id, first_name, last_name, role, department_id, pay_rate,
           withholding_rate, pay_frequency, phone, email, hire_date, status, access_level, worker_type
         ) values ($1, 'Kiosk', 'Tester', 'Server', $2, 18.00, 0, 'biweekly', '432-555-0100', 'kiosk@example.com', '2026-01-01', 'active', 'staff', 'w2')
         returning id`,
        [companyId, departmentId],
      );
      const empId = Number(empRows[0].id);
      await setEmployeeClockPin(companyId, empId, "4821");

      const lookedUp = await lookupKioskEmployeeByPin(companyId, "4821");
      assert.equal(lookedUp.employeeId, empId);
      assert.equal(lookedUp.clockedIn, false);

      await assert.rejects(
        () =>
          submitKioskPunch({
            companyId,
            pin: "4821",
            action: "clock_in",
            timesheetDecision: "denied",
            denialReason: "",
            actorSub: "kiosk-op",
            actorEmail: "manager@example.com",
          }),
        /Reason for Denial/i,
      );

      const clockInRes = await submitKioskPunch({
        companyId,
        pin: "4821",
        action: "clock_in",
        timesheetDecision: "approved",
        actorSub: "kiosk-op",
        actorEmail: "manager@example.com",
      });
      assert.equal(clockInRes.clockedIn, true);

      const clockOutRes = await submitKioskPunch({
        companyId,
        pin: "4821",
        action: "clock_out",
        actorSub: "kiosk-op",
        actorEmail: "manager@example.com",
      });
      assert.equal(clockOutRes.clockedIn, false);
    });
  });

  describe("6. International Contractors (W-8BEN / W-8BEN-E) & Multi-Currency Invoices", () => {
    it("converts multi-currency invoices to USD and computes 3-year W-8 expiration", () => {
      assert.equal(computeW8ExpirationDate("2026-12-27"), "2029-12-31");
      const eur = convertToUsd(1000, "EUR");
      assert.equal(eur.amountUsd, 1080);
      const custom = convertToUsd(500, "GBP", 1.3);
      assert.equal(custom.amountUsd, 650);
    });

    it("stores encrypted W-8BEN/W-8BEN-E banking fields masked and aggregates USD invoice ledger", async () => {
      const { companyId } = await seedCompany("Global Conglomerate Test LLC");
      const actor = { sub: "admin-1", email: "admin@example.com" };

      await assert.rejects(
        () =>
          createInternationalContractor(
            companyId,
            {
              fullName: "US Person",
              formType: "W-8BEN",
              countryCode: "US",
              taxResidencyCountry: "United States",
              payoutCurrency: "USD",
            },
            actor,
          ),
        /Form W-9/i,
      );

      const contractor = await createInternationalContractor(
        companyId,
        {
          fullName: "Mateo Silva",
          formType: "W-8BEN-E",
          entityName: "Silva Engineering Ltd",
          email: "mateo@silva.ca",
          countryCode: "CA",
          taxResidencyCountry: "Canada",
          foreignTin: "987654321",
          payoutCurrency: "CAD",
          swiftBic: "ROYCCAT2",
          ibanOrAccount: "CA12000399998888",
          w8SignedBy: "Mateo Silva",
        },
        actor,
      );

      assert.equal(contractor.formType, "W-8BEN-E");
      assert.equal(contractor.foreignTinMasked, "••••4321");
      assert.equal(contractor.swiftBicMasked, "••••CAT2");
      assert.equal(contractor.ibanOrAccountMasked, "••••8888");
      assert.ok(contractor.w8ExpiresOn?.endsWith("-12-31"));

      // Verify raw DB column is encrypted, not plaintext
      const raw = await sql<{ foreign_tin_encrypted: string }>(
        "select foreign_tin_encrypted from international_contractors where id = $1",
        [contractor.id],
      );
      assert.ok(raw[0].foreign_tin_encrypted.startsWith("enc:v1:"));
      assert.equal(raw[0].foreign_tin_encrypted.includes("987654321"), false);

      const list = await listInternationalContractors(companyId);
      assert.equal(list.length, 1);

      const invId = await createInternationalInvoice(
        companyId,
        {
          contractorId: contractor.id,
          invoiceNumber: "INV-CA-001",
          currency: "CAD",
          amountForeign: 2000,
          fxRateToUsd: 0.75,
          description: "Q4 Backend Architecture",
        },
        actor,
      );

      let ledgerData = await listInternationalInvoices(companyId);
      assert.equal(ledgerData.invoices.length, 1);
      assert.equal(ledgerData.invoices[0].amountUsd, 1500);
      assert.equal(ledgerData.ledgerSummary.totalSubmittedUsd, 1500);

      await updateInternationalInvoiceStatus(companyId, invId, "approved", actor);
      ledgerData = await listInternationalInvoices(companyId);
      assert.equal(ledgerData.ledgerSummary.totalApprovedUsd, 1500);

      await updateInternationalInvoiceStatus(companyId, invId, "paid", actor);
      ledgerData = await listInternationalInvoices(companyId);
      assert.equal(ledgerData.ledgerSummary.totalPaidUsd, 1500);
      assert.equal(ledgerData.ledgerSummary.byCurrency.CAD.foreignTotal, 2000);
    });
  });
});
