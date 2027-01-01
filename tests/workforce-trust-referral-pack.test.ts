import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { sql } from "../src/lib/db";
import {
  approvedUnpaidReimbursementsByEmployee,
  IRS_2027_BUSINESS_MILEAGE_RATE,
  irsMileageRateForDate,
  markApprovedReimbursementsPaid,
  reviewExpenseReimbursement,
  submitExpenseReimbursement,
} from "../src/lib/expenses";
import {
  getHrDocument,
  listHrDocuments,
  sendHrDocument,
  signHrDocument,
} from "../src/lib/hr-documents";
import {
  getOrCreateReferralCode,
  getReferralSummary,
  markReferralConverted,
  recordReferralSignup,
} from "../src/lib/referrals";
import { runBackupAndIntegrityCheck, runLiveSystemChecks } from "../src/lib/system-status";
import {
  detectWorkforceReminders,
  dispatchWorkforceReminders,
} from "../src/lib/workforce-reminders";
import { POST as cronWorkforcePost } from "../src/app/api/cron/workforce-reminders/route";
import { GET as backupCheckGet } from "../src/app/api/admin/backup-check/route";

async function createTestCompanyAndEmployee(tag: string) {
  const cRows = await sql<{ id: number }>(
    `insert into companies (name, industry, pay_schedule, timezone, subscription_status, billing_exempt)
     values ($1, 'restaurant', 'biweekly', 'America/Chicago', 'active', true)
     returning id`,
    [`Test Co ${tag}`],
  );
  const companyId = Number(cRows[0].id);
  const dRows = await sql<{ id: number }>(
    `insert into departments (company_id, name, color, sort_order)
     values ($1, 'Operations', '#1e40af', 1)
     returning id`,
    [companyId],
  );
  const departmentId = Number(dRows[0].id);
  const eRows = await sql<{ id: number }>(
    `insert into employees (company_id, department_id, first_name, last_name, role, pay_rate, phone, email, hire_date, status)
     values ($1, $2, 'Alex', $3, 'Staff', 20, '432-555-0199', $4, '2026-01-10', 'active')
     returning id`,
    [companyId, departmentId, tag, `alex-${tag}@example.com`],
  );
  return { companyId, departmentId, employeeId: Number(eRows[0].id), email: `alex-${tag}@example.com` };
}

describe("Workforce, Trust & Referral Pack", () => {
  it("1. detects missed clock-outs (>12h), unapproved/denied timesheets, upcoming shifts (<24h), and >=36h workweek, deduplicates, and protects cron with CRON_SECRET", async () => {
    const tag = `rem-${Date.now()}`;
    const { companyId, departmentId, employeeId } = await createTestCompanyAndEmployee(tag);

    const now = new Date("2027-01-13T18:00:00.000Z"); // Wednesday
    const punchAt = new Date(now.getTime() - 14 * 60 * 60 * 1000).toISOString(); // 14h ago

    // Missed clock-out (>12h open)
    await sql(
      `insert into time_punches (company_id, employee_id, punch_type, work_date, punched_at)
       values ($1, $2, 'clock_in', '2027-01-13', $3)`,
      [companyId, employeeId, punchAt],
    );

    // 4 days x 9.5h = 38h in workweek (Sun Jan 10 – Sat Jan 16), including pending & denied/flagged
    await sql(
      `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, authorization_status)
       values
         ($1, '2027-01-10', '08:00', '17:30', 0, 'approved', 'authorized'),
         ($1, '2027-01-11', '08:00', '17:30', 0, 'approved', 'authorized'),
         ($1, '2027-01-12', '08:00', '17:30', 0, 'pending', 'pending'),
         ($1, '2027-01-13', '08:00', '17:30', 0, 'flagged', 'rejected')`,
      [employeeId],
    );

    // Shift starting within 24h (Jan 14 at 08:00Z = 14h from now)
    await sql(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time)
       values ($1, $2, '2027-01-14', '08:00', '16:00')`,
      [employeeId, departmentId],
    );

    const detected = await detectWorkforceReminders({ now, companyId });
    const kinds = new Set(detected.map((d) => d.kind));
    assert.ok(kinds.has("missed_clock_out"), "should detect missed clock-out > 12h");
    assert.ok(kinds.has("unapproved_timesheet"), "should detect unapproved/denied timesheets");
    assert.ok(kinds.has("upcoming_shift"), "should detect upcoming shift within 24h");
    assert.ok(kinds.has("overtime_warning"), "should detect >= 36h in workweek");

    // Dispatch once
    const first = await dispatchWorkforceReminders({ now, companyId });
    assert.ok(first.sent >= 4, "first dispatch should send all detected reminders");
    assert.equal(first.skippedDuplicate, 0);

    // Verify in-app employee_alerts inbox received them
    const inbox = await sql<{ id: number }>(
      "select id from employee_alerts where company_id = $1 and employee_id = $2",
      [companyId, employeeId],
    );
    assert.ok(inbox.length >= 4, "reminders should appear in employee_alerts inbox");

    // Dispatch a second time — must deduplicate
    const second = await dispatchWorkforceReminders({ now, companyId });
    assert.equal(second.sent, 0, "second dispatch must not resend duplicates");
    assert.equal(second.skippedDuplicate, first.sent);

    // Cron endpoint auth check
    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-workforce-cron-secret";
    try {
      const unauth = await cronWorkforcePost(
        new Request("http://localhost/api/cron/workforce-reminders", { method: "POST" }),
      );
      assert.equal(unauth.status, 401);

      const okRes = await cronWorkforcePost(
        new Request("http://localhost/api/cron/workforce-reminders?dryRun=1", {
          method: "POST",
          headers: { authorization: "Bearer test-workforce-cron-secret" },
        }),
      );
      assert.equal(okRes.status, 200);
      const body = (await okRes.json()) as { dryRun: boolean; detected: number };
      assert.equal(body.dryRun, true);
      assert.ok(typeof body.detected === "number");
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });

  it("2. sends offer letters & handbook acknowledgements with tenant isolation, e-signs with IP/UA/audit log, and prevents double-signing", async () => {
    const tagA = `hrA-${Date.now()}`;
    const tagB = `hrB-${Date.now()}`;
    const coA = await createTestCompanyAndEmployee(tagA);
    const coB = await createTestCompanyAndEmployee(tagB);

    const doc = await sendHrDocument({
      companyId: coA.companyId,
      employeeId: coA.employeeId,
      docType: "offer_letter",
      title: "2027 Offer Letter — Shift Lead",
      body: "Welcome to Test Co! Your starting rate is $20/hr.",
      actorSub: "mgr-a",
      actorEmail: "mgr-a@example.com",
    });
    assert.equal(doc.status, "pending");

    // Tenant isolation: Company B cannot see Company A's document or send to Company A's employee
    assert.equal(await getHrDocument(coB.companyId, doc.id), null);
    await assert.rejects(
      () =>
        sendHrDocument({
          companyId: coB.companyId,
          employeeId: coA.employeeId,
          docType: "handbook",
          title: "Cross-tenant attempt",
          body: "Should fail",
          actorSub: "mgr-b",
          actorEmail: "mgr-b@example.com",
        }),
      /not found/i,
    );

    // Employee signs
    const signed = await signHrDocument({
      companyId: coA.companyId,
      docId: doc.id,
      employeeId: coA.employeeId,
      signedName: `Alex ${tagA}`,
      actorSub: "emp-a",
      actorEmail: coA.email,
      ip: "203.0.113.42",
      userAgent: "BlossomTestAgent/1.0",
    });
    assert.equal(signed.status, "signed");
    assert.equal(signed.signedName, `Alex ${tagA}`);
    assert.equal(signed.signerIp, "203.0.113.42");
    assert.equal(signed.signerUserAgent, "BlossomTestAgent/1.0");
    assert.equal(signed.signatureHash.length, 64);

    // Audit log recorded IP, UA, timestamp, signature
    const audits = await sql<{ action: string; new_values: string }>(
      "select action, new_values from audit_log where company_id = $1 and entity_type = 'hr_document_acknowledgement' and entity_id = $2 order by id desc",
      [coA.companyId, String(doc.id)],
    );
    assert.ok(audits.some((a) => a.action === "hr_document_signed" && a.new_values.includes("203.0.113.42") && a.new_values.includes("BlossomTestAgent/1.0")));

    // Duplicate sign rejected
    await assert.rejects(
      () =>
        signHrDocument({
          companyId: coA.companyId,
          docId: doc.id,
          employeeId: coA.employeeId,
          signedName: `Alex ${tagA}`,
          actorSub: "emp-a",
          actorEmail: coA.email,
          ip: "203.0.113.42",
          userAgent: "BlossomTestAgent/1.0",
        }),
      /already been signed/i,
    );

    const listed = await listHrDocuments({ companyId: coA.companyId, employeeId: coA.employeeId });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].status, "signed");
  });

  it("3. calculates 2027 IRS mileage ($0.765/mi per IR-2026-155), approves/denies claims, queues non-taxable reimbursements, and marks paid on payroll run", async () => {
    assert.equal(IRS_2027_BUSINESS_MILEAGE_RATE.ratePerMile, 0.765);
    assert.ok(IRS_2027_BUSINESS_MILEAGE_RATE.sourceUrl.includes("irs.gov"));
    assert.equal(irsMileageRateForDate("2027-02-15").ratePerMile, 0.765);
    assert.equal(irsMileageRateForDate("2026-08-15").ratePerMile, 0.76);
    assert.equal(irsMileageRateForDate("2026-03-15").ratePerMile, 0.725);

    const tag = `exp-${Date.now()}`;
    const { companyId, employeeId, email } = await createTestCompanyAndEmployee(tag);

    const mileage = await submitExpenseReimbursement({
      companyId,
      employeeId,
      kind: "mileage",
      description: "Midland to Odessa client visit",
      expenseDate: "2027-01-15",
      miles: 40,
      actorSub: "emp-sub",
      actorEmail: email,
    });
    assert.equal(mileage.amount, 30.6); // 40 * 0.765
    assert.equal(mileage.mileageRate, 0.765);
    assert.equal(mileage.status, "pending");

    const receipt = await submitExpenseReimbursement({
      companyId,
      employeeId,
      kind: "expense",
      category: "Supplies",
      description: "Printer paper",
      expenseDate: "2027-01-16",
      amount: 24.5,
      actorSub: "emp-sub",
      actorEmail: email,
    });

    const approved = await reviewExpenseReimbursement({
      companyId,
      id: mileage.id,
      decision: "approved",
      actorSub: "mgr-sub",
      actorEmail: "mgr@example.com",
    });
    assert.equal(approved.status, "approved");

    const denied = await reviewExpenseReimbursement({
      companyId,
      id: receipt.id,
      decision: "denied",
      reviewNote: "Missing receipt",
      actorSub: "mgr-sub",
      actorEmail: "mgr@example.com",
    });
    assert.equal(denied.status, "denied");

    // Only approved item queues for payroll
    const queued = await approvedUnpaidReimbursementsByEmployee(companyId);
    assert.equal(queued.get(employeeId), 30.6);

    // Create a pay run and mark paid
    const runRows = await sql<{ id: number }>(
      `insert into pay_runs (company_id, period_start, period_end, pay_date, pay_frequency, status, gross_total, net_total)
       values ($1, '2027-01-01', '2027-01-14', '2027-01-15', 'biweekly', 'processed', 1000, 850)
       returning id`,
      [companyId],
    );
    const runId = Number(runRows[0].id);
    const paidCount = await markApprovedReimbursementsPaid(companyId, runId, [employeeId]);
    assert.equal(paidCount, 1);

    const queuedAfter = await approvedUnpaidReimbursementsByEmployee(companyId);
    assert.equal(queuedAfter.get(employeeId), undefined);
  });

  it("4. runs live /status checks with real history, verifies /api/admin/backup-check DB & SHA-256 audit chain, and checks /trust <-> /status links", async () => {
    const report = await runLiveSystemChecks({ recordHistory: true });
    assert.equal(report.checks.length, 5);
    assert.deepEqual(
      report.checks.map((c) => c.id),
      ["web_app", "database", "payroll_engine", "firewall", "email_config"],
    );
    assert.ok(report.history.length >= 1, "should record real check history");

    const backup = await runBackupAndIntegrityCheck();
    assert.equal(backup.database.connected, true);
    assert.ok(backup.rowCounts.schemaMigrations > 0);
    assert.equal(backup.auditChain.monotonicIdsVerified, true);
    assert.equal(backup.auditChain.sha256ChainHash.length, 64);

    // Protect /api/admin/backup-check with CRON_SECRET
    const prevSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-backup-cron-secret";
    try {
      const unauth = await backupCheckGet(new Request("http://localhost/api/admin/backup-check"));
      assert.ok(unauth.status === 401 || unauth.status === 403);

      const authRes = await backupCheckGet(
        new Request("http://localhost/api/admin/backup-check", {
          headers: { "x-cron-secret": "test-backup-cron-secret" },
        }),
      );
      assert.equal(authRes.status, 200);
      const data = (await authRes.json()) as { ok: boolean; auditChain: { sha256ChainHash: string } };
      assert.equal(data.ok, true);
      assert.equal(data.auditChain.sha256ChainHash.length, 64);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }

    const trustSrc = readFileSync("src/app/trust/page.tsx", "utf8");
    const statusSrc = readFileSync("src/app/status/page.tsx", "utf8");
    assert.ok(trustSrc.includes('href="/status"'), "/trust must link to /status");
    assert.ok(statusSrc.includes('href="/trust"'), "/status must link back to /trust");
  });

  it("5. generates employer and CPA partner referral links, attributes signups, tracks conversions and earned free-month credits", async () => {
    const tag = `ref-${Date.now()}`;
    const { companyId } = await createTestCompanyAndEmployee(tag);

    const empCode = await getOrCreateReferralCode({
      ownerType: "employer",
      companyId,
      ownerSub: `owner-${tag}`,
      ownerEmail: `owner-${tag}@example.com`,
      label: "West Texas Cafe",
    });
    assert.ok(empCode.url.startsWith("https://blossompayroll.com/?ref="));

    const partnerCode = await getOrCreateReferralCode({
      ownerType: "partner",
      ownerSub: `cpa-${tag}`,
      ownerEmail: `cpa-${tag}@example.com`,
      label: "Permian CPA Group",
    });
    assert.ok(partnerCode.url.startsWith("https://blossompayroll.com/?ref=cpa-"));

    // Prevent self-referral
    const selfAttempt = await recordReferralSignup({
      code: empCode.code,
      referredEmail: `owner-${tag}@example.com`,
    });
    assert.equal(selfAttempt.attributed, false);

    // Record valid referred signup
    const referredEmail = `newbiz-${tag}@example.com`;
    const attr = await recordReferralSignup({
      code: empCode.code,
      referredEmail,
      referredSub: `sub-${tag}`,
    });
    assert.equal(attr.attributed, true);

    // Convert referred business -> earns 1 free month credit
    const conv = await markReferralConverted({
      referredEmail,
      referredCompanyId: companyId,
    });
    assert.equal(conv.converted, true);
    assert.equal(conv.creditMonths, 1);

    const summary = await getReferralSummary({
      ownerType: "employer",
      companyId,
      ownerSub: `owner-${tag}`,
      ownerEmail: `owner-${tag}@example.com`,
    });
    assert.equal(summary.totals.referredSignups, 1);
    assert.equal(summary.totals.conversions, 1);
    assert.equal(summary.totals.earnedFreeMonths, 1);
    assert.equal(summary.totals.availableFreeMonths, 1);
  });
});
