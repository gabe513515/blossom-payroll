import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateWafRequest, BLOCKED_SENSITIVE_PATHS, BLOCKED_SCANNER_AGENTS } from "../src/lib/waf";
import { clearIdempotencyStore, withIdempotency } from "../src/lib/idempotency";
import { computeAuditChainHash, formatAuditEvidenceCsv } from "../src/lib/security-readiness";
import { calculateLocalWithholding, resolveInterstateReciprocity } from "../src/lib/local-tax";
import {
  buildEftpsDepositCalendar,
  calculateEftpsDueDate,
  determineDepositSchedule,
} from "../src/lib/eftps-schedule";
import {
  build1099NecIrisCsv,
  build1099NecIrisJson,
  buildForm940EfilePayload,
  buildForm941EfilePayload,
  buildW2Efw2File,
  EFW2_RECORD_LENGTH,
} from "../src/lib/efile-payloads";
import { buildNachaFile, RECORD_LENGTH } from "../src/lib/nacha";
import {
  buildAccountingJournal,
  buildIifJournal,
  buildNetSuiteJournalCsv,
  buildQuickBooksCsv,
  buildXeroJournalCsv,
} from "../src/lib/accounting-journal";
import {
  buildCashRequirementReport,
  buildDepartmentLocationLaborReport,
  buildPayrollRegisterCsv,
  buildPayrollRegisterPdf,
  buildPrworaNewHireCsv,
  buildWorkersCompReport,
} from "../src/lib/payroll-reports";
import { calculatePayrollBenefits, IRS_LIMITS_2026 } from "../src/lib/benefits-caps";
import {
  calculateEscalation,
  OFFENSE_CATALOG,
  offensesForTier,
  replayStanding,
} from "../src/lib/corrective-discipline";
import { buildEmployerOnboardingChecklist } from "../src/lib/employer-onboarding";
import {
  buildComplianceDocPdf,
  buildExternalReadinessChecklist,
  generateCompliancePack,
} from "../src/lib/compliance-pack";

describe("1. Security & Origin WAF + Canonical Redirect + Idempotency", () => {
  it("blocks all sensitive scanner paths with 403 on every hostname", () => {
    for (const path of BLOCKED_SENSITIVE_PATHS) {
      const res = evaluateWafRequest({ pathname: path, host: "blossom-payroll.onrender.com", nodeEnv: "production" });
      assert.equal(res.action, "block");
      if (res.action === "block") assert.equal(res.status, 403);
    }
  });

  it("blocks SQLi, XSS, and path-traversal payloads", () => {
    const probes = [
      { pathname: "/api/test", search: "?q=1%20UNION%20SELECT%20*from%20users" },
      { pathname: "/search", search: "?x=<script>alert(1)</script>" },
      { pathname: "/files/../../etc/passwd", search: "" },
      { pathname: "/search", search: "?x=%3cscript%3e" },
    ];
    for (const probe of probes) {
      const res = evaluateWafRequest({ ...probe, host: "blossompayroll.com", nodeEnv: "production" });
      assert.equal(res.action, "block");
    }
  });

  it("blocks vulnerability scanner User-Agents", () => {
    for (const ua of BLOCKED_SCANNER_AGENTS) {
      const res = evaluateWafRequest({ pathname: "/", userAgent: `Mozilla/5.0 (${ua}/1.0)`, host: "blossompayroll.com" });
      assert.equal(res.action, "block");
    }
  });

  it("redirects blossom-payroll.onrender.com to https://blossompayroll.com with 301 in production except health/webhooks", () => {
    const redir = evaluateWafRequest({
      pathname: "/payroll",
      search: "?tab=runs",
      host: "blossom-payroll.onrender.com",
      nodeEnv: "production",
    });
    assert.deepEqual(redir, {
      action: "redirect",
      status: 301,
      location: "https://blossompayroll.com/payroll?tab=runs",
    });

    const health = evaluateWafRequest({
      pathname: "/api/health",
      host: "blossom-payroll.onrender.com",
      nodeEnv: "production",
    });
    assert.equal(health.action, "allow");

    const webhook = evaluateWafRequest({
      pathname: "/api/webhooks/stripe",
      host: "blossom-payroll.onrender.com",
      nodeEnv: "production",
    });
    assert.equal(webhook.action, "allow");
  });

  it("prevents double-submit with idempotency locks and replays completed results", async () => {
    clearIdempotencyStore();
    let count = 0;
    const first = await withIdempotency({
      scope: "payroll_run",
      key: "k-1",
      run: async () => {
        count += 1;
        return { status: 200, body: { runId: 42 } };
      },
    });
    const second = await withIdempotency({
      scope: "payroll_run",
      key: "k-1",
      run: async () => {
        count += 1;
        return { status: 200, body: { runId: 99 } };
      },
    });
    assert.equal(count, 1);
    assert.equal(first.replayed, false);
    assert.equal(second.replayed, true);
    assert.equal(second.body.runId, 42);
  });

  it("computes deterministic SHA-256 audit chain hash and formula-safe CSV", () => {
    const rows = [
      {
        id: 1,
        actor_email: "admin@blossompayroll.com",
        action: "payroll_run",
        entity_type: "pay_run",
        entity_id: "10",
        old_values: "{}",
        new_values: '{"gross":5000}',
        created_at: "2026-12-27T12:00:00Z",
      },
    ];
    const hash1 = computeAuditChainHash(rows);
    const hash2 = computeAuditChainHash(rows);
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64);
    const csv = formatAuditEvidenceCsv(rows, hash1);
    assert.ok(csv.includes(hash1));
  });
});

describe("2. Local Taxes, Reciprocity, EFTPS, E-File, NACHA, GL, Reports & Benefits", () => {
  it("calculates major US local taxes and interstate reciprocity rules", () => {
    const nyc = calculateLocalWithholding({ jurisdiction: "NY-NYC", taxableWages: 2000, resident: true });
    assert.equal(nyc.taxAmount, 77.52);

    const yonkersRes = calculateLocalWithholding({
      jurisdiction: "NY-YONKERS",
      taxableWages: 2000,
      resident: true,
      stateWithholding: 100,
    });
    assert.equal(yonkersRes.taxAmount, 16.75);

    const phlNonRes = calculateLocalWithholding({ jurisdiction: "PA-PHL", taxableWages: 1000, resident: false });
    assert.equal(phlNonRes.taxAmount, 34.3);

    const detroitRes = calculateLocalWithholding({ jurisdiction: "MI-DETROIT", taxableWages: 1000, resident: true });
    assert.equal(detroitRes.taxAmount, 24);

    const louisville = calculateLocalWithholding({ jurisdiction: "KY-LOUISVILLE", taxableWages: 1000, resident: true });
    assert.equal(louisville.taxAmount, 22);

    const njPa = resolveInterstateReciprocity("PA", "NJ");
    assert.equal(njPa.reciprocal, true);
    assert.equal(njPa.withholdingState, "NJ");

    const vaMd = resolveInterstateReciprocity("MD", "VA");
    assert.equal(vaMd.reciprocal, true);
    assert.equal(vaMd.withholdingState, "VA");

    const ilWi = resolveInterstateReciprocity("IL", "WI");
    assert.equal(ilWi.reciprocal, true);
    assert.equal(ilWi.withholdingState, "WI");
  });

  it("generates IRS EFTPS monthly, semi-weekly, and $100k next-day deposit schedules", () => {
    assert.equal(determineDepositSchedule(35_000), "monthly");
    assert.equal(determineDepositSchedule(65_000), "semiweekly");

    const monthly = calculateEftpsDueDate({ payDate: "2026-03-20", depositAmount: 4500, schedule: "monthly" });
    assert.equal(monthly.dueDate, "2026-04-15");

    // 2026-03-19 is Thursday -> following Wednesday is 2026-03-25
    const semi = calculateEftpsDueDate({ payDate: "2026-03-19", depositAmount: 8000, schedule: "semiweekly" });
    assert.equal(semi.dueDate, "2026-03-25");

    // $100k Next-Day rule on Friday 2026-03-20 -> Monday 2026-03-23
    const nextDay = calculateEftpsDueDate({ payDate: "2026-03-20", depositAmount: 105_000, schedule: "monthly" });
    assert.equal(nextDay.nextDayRuleTriggered, true);
    assert.equal(nextDay.dueDate, "2026-03-23");

    const cal = buildEftpsDepositCalendar({
      lookbackTaxLiability: 20_000,
      runs: [{ runId: 1, payDate: "2026-03-20", depositAmount: 105_000 }],
    });
    assert.equal(cal.schedule, "semiweekly");
  });

  it("generates exact 512-char W-2 EFW2, 1099-NEC IRIS, and 941/940 e-file payloads", () => {
    const efw2 = buildW2Efw2File(
      {
        taxYear: 2026,
        ein: "12-3456789",
        companyName: "Blossom Payroll LLC",
        streetAddress: "100 Main St",
        city: "Midland",
        state: "TX",
        zip: "79701",
        contactName: "Gabe Espinoza",
        contactPhone: "4325550100",
        contactEmail: "support@blossompayroll.com",
      },
      [
        {
          ssn: "123-45-6789",
          firstName: "Jane",
          lastName: "Doe",
          streetAddress: "200 Oak Ave",
          city: "Midland",
          state: "TX",
          zip: "79701",
          wages: 52_000,
          federalTaxWithheld: 6200,
          socialSecurityWages: 52_000,
          socialSecurityTax: 3224,
          medicareWages: 52_000,
          medicareTax: 754,
          box12D: 4000,
        },
      ],
    );
    const lines = efw2.content.split("\r\n").filter((line) => line.length > 0);
    assert.equal(lines.length, 6); // RA, RE, RW, RS, RT, RF
    for (const line of lines) {
      assert.equal(line.length, EFW2_RECORD_LENGTH);
    }
    assert.ok(lines[0].startsWith("RA"));
    assert.ok(lines[5].startsWith("RF"));

    const irisCsv = build1099NecIrisCsv([
      {
        taxYear: 2026,
        payerTin: "12-3456789",
        payerName: "Blossom Payroll LLC",
        payerAddress: "100 Main St",
        payerCity: "Midland",
        payerState: "TX",
        payerZip: "79701",
        recipientTin: "98-7654321",
        recipientName: "Alex Contractor",
        recipientAddress: "50 Elm St",
        recipientCity: "Austin",
        recipientState: "TX",
        recipientZip: "78701",
        nonemployeeCompensation: 4250,
      },
    ]);
    assert.ok(irisCsv.includes("1099-NEC"));
    assert.ok(irisCsv.includes("4250.00"));

    const irisJson = build1099NecIrisJson([]);
    assert.equal(irisJson.schema, "IRS-IRIS-1099-NEC-2027");

    const f941 = buildForm941EfilePayload({
      ein: "12-3456789",
      companyName: "Blossom Payroll LLC",
      year: 2026,
      quarter: 1,
      employeeCount: 5,
      wagesTipsOtherComp: 50_000,
      federalIncomeTaxWithheld: 5000,
      taxableSocialSecurityWages: 50_000,
      taxableMedicareWages: 50_000,
      additionalMedicareWages: 0,
      totalDepositsForQuarter: 12_650,
    });
    assert.equal(f941.lines.line6TotalTaxesBeforeAdjustments, 12_650);
    assert.equal(f941.lines.line14BalanceDue, 0);

    const f940 = buildForm940EfilePayload({
      ein: "12-3456789",
      companyName: "Blossom Payroll LLC",
      year: 2026,
      state: "TX",
      totalPaymentsToAllEmployees: 100_000,
      paymentsExceedingFutaBase: 65_000,
      futaTaxDepositedForYear: 210,
    });
    assert.equal(f940.lines.line7TotalTaxableFutaWages, 35_000);
    assert.equal(f940.lines.line8FutaTaxBeforeAdjustments, 210);
  });

  it("generates balanced 94-char NACHA PPD/CCD files with debit offset", () => {
    const res = buildNachaFile({
      origin: {
        bankRouting: "111000025",
        bankName: "FIRST BANK",
        companyName: "BLOSSOM PAYROLL",
        ein: "12-3456789",
      },
      entries: [
        {
          employeeId: 1,
          name: "Jane Doe",
          routing: "021000021",
          account: "123456789",
          accountType: "checking",
          netPay: 1450.25,
        },
      ],
      effectiveDate: "2026-12-31",
      secCode: "CCD",
      balancedOffset: true,
      companyAccount: "9988776655",
    });
    assert.equal(res.balanced, true);
    assert.equal(res.debitCents, 145025);
    assert.equal(res.creditCents, 145025);
    assert.equal(res.secCode, "CCD");
    const lines = res.content.trimEnd().split("\r\n");
    assert.equal(lines.length % 10, 0);
    for (const line of lines) assert.equal(line.length, RECORD_LENGTH);
    assert.ok(lines[1].includes("CCD"));
  });

  it("generates QuickBooks IIF/CSV, Xero CSV, and NetSuite CSV journal exports", () => {
    const journal = buildAccountingJournal({
      runId: 7,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-15",
      stubs: [
        {
          departmentName: "Operations",
          workerType: "w2",
          grossPay: 2000,
          netPay: 1500,
          federalWithholding: 250,
          stateWithholding: 97,
          employeeSocialSecurity: 124,
          employeeMedicare: 29,
        },
      ],
    });
    assert.equal(journal.balanced, true);
    assert.ok(buildIifJournal(journal).includes("!TRNS"));
    assert.ok(buildQuickBooksCsv(journal).includes("JournalNo,JournalDate"));
    assert.ok(buildXeroJournalCsv(journal).includes("*Narration,*Date"));
    assert.ok(buildNetSuiteJournalCsv(journal).includes("External ID,Date,Memo,Subsidiary"));
  });

  it("builds Payroll Register CSV/PDF, Cash Requirement, Labor Cost, Workers Comp (excl OT premium), and PRWORA New Hire CSV", () => {
    const rows = [
      {
        employeeId: 1,
        employeeName: "Jane Doe",
        department: "Kitchen",
        location: "Midland",
        workerType: "w2",
        regularHours: 40,
        overtimeHours: 10,
        hourlyRate: 20,
        grossPay: 1100, // 40*20 + 10*30 = 1100; OT premium = 10*20*0.5 = 100
        federalTax: 110,
        stateTax: 0,
        socialSecurity: 68.2,
        medicare: 15.95,
        netPay: 905.85,
        workersCompClassCode: "9079",
      },
    ];
    assert.ok(buildPayrollRegisterCsv(rows).includes("Jane Doe"));
    const pdf = buildPayrollRegisterPdf({
      companyName: "Blossom Payroll",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-15",
      rows,
    });
    assert.ok(pdf.toString("latin1").startsWith("%PDF-1.4"));

    const cash = buildCashRequirementReport({ rows });
    assert.ok(cash.totalCashRequired > cash.employeeNetPay);

    const labor = buildDepartmentLocationLaborReport(rows);
    assert.equal(labor[0].department, "Kitchen");

    const wc = buildWorkersCompReport(rows, { "9079": 1.2 });
    assert.equal(wc.rows[0].excludedOvertimePremium, 100);
    assert.equal(wc.rows[0].subjectWages, 1000);
    assert.equal(wc.rows[0].estimatedPremium, 12);

    const prwora = buildPrworaNewHireCsv([
      {
        employeeFirstName: "Jane",
        employeeLastName: "Doe",
        employeeSsn: "123-45-6789",
        employeeAddress: "200 Oak Ave",
        employeeCity: "Midland",
        employeeState: "TX",
        employeeZip: "79701",
        hireDate: "2026-12-01",
        workState: "TX",
        employerFein: "12-3456789",
        employerName: "Blossom Payroll LLC",
        employerAddress: "100 Main St",
        employerCity: "Midland",
        employerState: "TX",
        employerZip: "79701",
      },
    ]);
    assert.ok(prwora.includes("Employee SSN") && prwora.includes("Employer FEIN"));
  });

  it("calculates Section 125, HSA/FSA 2026 caps, 401(k)/Roth with age 50+ catch-up & W-2 Box 12 codes", () => {
    const res = calculatePayrollBenefits({
      grossWages: 5000,
      age: 54,
      familyHsa: false,
      section125Medical: 200,
      section125Dental: 25,
      employerHealthContribution: 400,
      hsaEmployee: 300,
      hsaEmployer: 100,
      taxYear: 2026,
      ytdHsa: 4200, // 2026 self cap is 4400 -> employee capped at 200, employer at 0
      fsaEmployee: 100,
      pretax401k: 500,
      roth401k: 200,
      ytd401k: IRS_LIMITS_2026.elective401k, // age 54 gets $8,000 catch-up room
      employerMatchPercent: 100,
      employerMatchCapPercent: 0.04,
    });
    assert.equal(res.hsaEmployeeCapped, 200);
    assert.equal(res.hsaEmployerCapped, 0);
    assert.equal(res.pretax401kCapped, 500);
    assert.equal(res.roth401kCapped, 200);
    assert.equal(res.employer401kMatch, 200); // 4% of 5000
    const codes = Object.fromEntries(res.w2Box12.map((b) => [b.code, b.amount]));
    assert.equal(codes.DD, 625);
    assert.equal(codes.D, 500);
    assert.equal(codes.AA, 200);
    assert.equal(codes.W, 200);
  });
});

describe("3. Expanded Corrective Actions Catalogs & Escalation Rules", () => {
  it("provides comprehensive distinct enterprise HR offenses in all three tiers without third-party brand names", () => {
    const regular = offensesForTier("regular");
    const moderate = offensesForTier("moderate");
    const serious = offensesForTier("serious");
    assert.ok(regular.length >= 12);
    assert.ok(moderate.length >= 12);
    assert.ok(serious.length >= 11);

    const allText = OFFENSE_CATALOG.map((o) => o.label.toLowerCase()).join(" ");
    for (const brand of ["walmart", "target", "starbucks", "chick-fil-a", "shrm"]) {
      assert.equal(allText.includes(brand), false);
    }
  });

  it("preserves exact escalation logic across Regular, Moderate, and Serious tiers", () => {
    assert.equal(calculateEscalation("level_0", "regular").resultingLevel, "level_1");
    assert.equal(calculateEscalation("level_1", "regular").resultingLevel, "level_2");
    assert.equal(calculateEscalation("level_2", "regular").resultingLevel, "level_3");
    assert.equal(calculateEscalation("level_3", "regular").resultingLevel, "terminated");

    assert.equal(calculateEscalation("level_0", "moderate").resultingLevel, "level_2");
    assert.equal(calculateEscalation("level_1", "moderate").resultingLevel, "level_2");
    assert.equal(calculateEscalation("level_2", "moderate").resultingLevel, "level_3");
    assert.equal(calculateEscalation("level_3", "moderate").resultingLevel, "terminated");

    assert.equal(calculateEscalation("level_0", "serious").resultingLevel, "level_3");
    assert.equal(calculateEscalation("level_3", "serious").willTerminate, true);

    const standing = replayStanding(
      [
        { id: 1, offenseTier: "serious", incidentDate: "2026-12-01", expiresOn: "2027-06-01" },
        { id: 2, offenseTier: "regular", incidentDate: "2026-12-10", expiresOn: "2027-06-10" },
      ],
      "2026-12-27",
    );
    assert.equal(standing, "terminated");
  });
});

describe("4. Company Setup Wizard & Compliance Legal Pack Generator", () => {
  it("tracks completion percentage on Company Setup & Go-Live Readiness Wizard", () => {
    const checklist = buildEmployerOnboardingChecklist({
      employeeCount: 3,
      hasPaySchedule: true,
      hasBankAch: true,
      payRunCount: 1,
      hasPayoutExport: false,
      hasLegalTaxIds: true,
      hasSecurityMfa: true,
    });
    assert.equal(checklist.total, 7);
    assert.equal(checklist.completed, 6);
    assert.equal(checklist.percent, 86);
  });

  it("populates all 6 legal documents with LLC details and renders valid PDFs + external checklist", () => {
    const docs = generateCompliancePack({
      legalName: "Blossom Payroll LLC",
      ein: "12-3456789",
      registeredAddress: "100 Main St, Midland, TX 79701",
      stateOfFormation: "TX",
      supportEmail: "legal@blossompayroll.com",
    });
    assert.equal(docs.length, 6);
    for (const doc of docs) {
      assert.ok(doc.plainText.includes("Blossom Payroll LLC"));
      assert.ok(doc.plainText.includes("12-3456789"));
      assert.ok(doc.printableHtml.includes("<!doctype html>"));
      const pdf = buildComplianceDocPdf(doc);
      assert.ok(pdf.toString("latin1").startsWith("%PDF-1.4"));
    }

    const external = buildExternalReadinessChecklist({
      legalName: "Blossom Payroll LLC",
      ein: "12-3456789",
    });
    assert.equal(external.length, 5);
    assert.equal(external.find((i) => i.key === "llc_ein")?.ready, true);
  });
});
