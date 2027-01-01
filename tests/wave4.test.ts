import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as signup } from "../src/app/api/auth/signup/route";
import { PATCH as patchTimekeeping } from "../src/app/api/timekeeping/route";
import { POST as createOnboardingAccount } from "../src/app/api/hire-onboarding/[token]/account/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { TERMS_VERSION, termsConsentForEmail } from "../src/lib/consent";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { assertFlsaTimekeeping } from "../src/lib/flsa";
import { validateI9OfficialUpload } from "../src/lib/i9-docs";
import { extraWithholdingForPeriod } from "../src/lib/payroll";
import { previewPayroll } from "../src/lib/payroll-data";
import { purgeExpiredCompanies } from "../src/lib/retention";
import { createSessionCookie } from "../src/lib/session";
import { calculatePayrollTax } from "../src/lib/tax";
import { beginTotpEnrollment, confirmTotpEnrollment, readTotpSecret } from "../src/lib/two-factor";
import { totpAt } from "../src/lib/totp";
import { HttpError } from "../src/lib/validate";
import {
  acceptOffer,
  createOffer,
  markAccountCreated,
  saveOnboardingDetails,
  saveW4Onboarding,
} from "../src/lib/offers";
import { listJobRoles } from "../src/lib/roles";

function jsonRequest(url: string, body: unknown, ip: string, cookie = ""): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function paidCompany(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Wave Four Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email, accountId: account.id };
}

describe("Wave 4 compliance safeguards", () => {
  it("rejects signup and onboarding account creation without Terms consent and records version 2026-12-27-v5", async () => {
    const denied = await signup(
      jsonRequest("http://127.0.0.1/api/auth/signup", { name: "No Terms", email: `noterms-${Date.now()}@example.com`, password: "correct-horse-battery" }, "203.0.113.40"),
    );
    assert.equal(denied.status, 400);

    const email = `terms-${Date.now()}@example.com`;
    const accepted = await signup(
      jsonRequest(
        "http://127.0.0.1/api/auth/signup",
        { name: "Terms Owner", email, password: "correct-horse-battery", termsAccepted: true },
        "203.0.113.41",
      ),
    );
    assert.equal(accepted.status, 201);
    const stored = await sql<{ terms_version: string; terms_accepted_at: string | null }>(
      "select terms_version, terms_accepted_at::text as terms_accepted_at from password_accounts where email = $1",
      [email],
    );
    assert.equal(TERMS_VERSION, "2026-12-27-v5");
    assert.equal(stored[0]?.terms_version, TERMS_VERSION);
    assert.ok(stored[0]?.terms_accepted_at);
    assert.equal((await termsConsentForEmail(email)).version, TERMS_VERSION);

    const owner = await paidCompany("consent-hire");
    const roles = await listJobRoles(owner.companyId);
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    const hireEmail = `hire-${Date.now()}@example.com`;
    const created = await createOffer(owner.companyId, "Consent Co", "user:test", {
      firstName: "Casey",
      lastName: "Ng",
      email: hireEmail,
      roleId: roles[0].id,
      departmentId: department.id,
      payRate: 18,
      payFrequency: "weekly",
      startDate: "2026-12-22",
    });
    const token = created.email.onboardingPath.split("/onboarding/")[1];
    assert.ok(token);
    await acceptOffer(token, "Casey Ng");
    const blocked = await createOnboardingAccount(
      jsonRequest(`http://127.0.0.1/api/hire-onboarding/${token}/account`, { password: "correct-horse-battery" }, "203.0.113.42"),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(blocked.status, 400);
    const opened = await createOnboardingAccount(
      jsonRequest(
        `http://127.0.0.1/api/hire-onboarding/${token}/account`,
        { password: "correct-horse-battery", termsAccepted: true },
        "203.0.113.43",
      ),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(opened.status, 200);
    await markAccountCreated(token);
  });

  it("rejects weekly overtime above 40, multipliers below 1.5, and down rounding", async () => {
    assert.throws(() => assertFlsaTimekeeping({ overtimeWeeklyHours: 45, overtimeMultiplier: 1.5, roundingMode: "nearest" }), HttpError);
    assert.throws(() => assertFlsaTimekeeping({ overtimeWeeklyHours: 40, overtimeMultiplier: 1.25, roundingMode: "nearest" }), HttpError);
    assert.throws(() => assertFlsaTimekeeping({ overtimeWeeklyHours: 40, overtimeMultiplier: 1.5, roundingMode: "down" }), HttpError);
    assert.doesNotThrow(() => assertFlsaTimekeeping({ overtimeWeeklyHours: 40, overtimeMultiplier: 1.5, roundingMode: "nearest" }));

    const owner = await paidCompany("flsa");
    const denied = await patchTimekeeping(
      new Request("http://127.0.0.1/api/timekeeping", {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: owner.cookie },
        body: JSON.stringify({ overtimeWeeklyHours: 44, overtimeMultiplier: 1.5, roundingMode: "nearest" }),
      }),
    );
    assert.equal(denied.status, 400);
  });

  it("encrypts TOTP secrets and still accepts legacy plaintext rows", async () => {
    const owner = await paidCompany("totp");
    const enrollment = await beginTotpEnrollment(owner.accountId, owner.email);
    const stored = (await sql<{ totp_secret: string }>("select totp_secret from password_accounts where id = $1", [owner.accountId]))[0];
    assert.equal(stored.totp_secret.startsWith("enc:v1:"), true);
    assert.equal(readTotpSecret(stored.totp_secret), enrollment.secret);
    const codes = await confirmTotpEnrollment(owner.accountId, totpAt(enrollment.secret));
    assert.equal(codes.length > 0, true);

    const legacy = await paidCompany("totp-legacy");
    const secret = enrollment.secret;
    await sql("update password_accounts set totp_secret = $1 where id = $2", [secret, legacy.accountId]);
    assert.equal(readTotpSecret(secret), secret);
    const legacyCodes = await confirmTotpEnrollment(legacy.accountId, totpAt(secret));
    assert.equal(legacyCodes.length > 0, true);
    const upgraded = (await sql<{ totp_secret: string }>("select totp_secret from password_accounts where id = $1", [legacy.accountId]))[0];
    assert.equal(upgraded.totp_secret.startsWith("enc:v1:"), true);
  });

  it("accepts official I-9 PDF/PNG/JPG uploads up to 10 MB and rejects other files", () => {
    const pdf = Buffer.from("%PDF-1.4 official form");
    assert.equal(validateI9OfficialUpload(pdf, "application/pdf", "i9.pdf").mime, "application/pdf");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.equal(validateI9OfficialUpload(png, "image/png", "i9.png").mime, "image/png");
    assert.throws(() => validateI9OfficialUpload(Buffer.from("not-a-file"), "text/plain", "notes.txt"), HttpError);
    assert.throws(() => validateI9OfficialUpload(Buffer.alloc(10 * 1024 * 1024 + 1, 0x25), "application/pdf", "big.pdf"), HttpError);
  });

  it("saves complete W-4 elections and uses dollar extra withholding in payroll", async () => {
    const owner = await paidCompany("w4-full");
    const roles = await listJobRoles(owner.companyId);
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [owner.companyId]))[0];
    const email = `w4-${Date.now()}@example.com`;
    const created = await createOffer(owner.companyId, "W4 Co", "user:test", {
      firstName: "Willa",
      lastName: "Ford",
      email,
      roleId: roles[0].id,
      departmentId: department.id,
      payRate: 40,
      payFrequency: "weekly",
      startDate: "2026-12-14",
    });
    const token = created.email.onboardingPath.split("/onboarding/")[1];
    await acceptOffer(token, "Willa Ford");
    await saveOnboardingDetails(token, {
      phone: "432-555-0111",
      addressLine1: "200 Main",
      city: "Midland",
      state: "TX",
      postalCode: "79701",
      emergencyName: "Pat Ford",
      emergencyPhone: "432-555-0112",
      emergencyRelation: "Sibling",
    });
    await saveW4Onboarding(token, {
      w4FilingStatus: "married",
      w4MultipleJobs: true,
      w4DependentsAmount: 2000,
      w4OtherIncome: 0,
      w4Deductions: 0,
      w4ExtraWithholding: 25,
    });
    const employee = (await sql<{ id: number }>("select id from employees where company_id = $1 and email = $2", [owner.companyId, email]))[0];
    const row = (
      await sql<{ w4_filing_status: string; w4_extra_withholding: number | string; w4_multiple_jobs: boolean | number; w4_dependents_amount: number | string }>(
        "select w4_filing_status, w4_extra_withholding, w4_multiple_jobs, w4_dependents_amount from employee_onboarding where employee_id = $1",
        [employee.id],
      )
    )[0];
    assert.equal(row.w4_filing_status, "married");
    assert.equal(Number(row.w4_extra_withholding), 25);
    assert.equal(Boolean(row.w4_multiple_jobs), true);
    assert.equal(Number(row.w4_dependents_amount), 2000);

    for (const workDate of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
      await sql(
        `insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips)
         values ($1, $2, '09:00', '17:00', 0, 'approved', '', 0)`,
        [employee.id, workDate],
      );
    }
    const preview = await previewPayroll(owner.companyId, "2026-12-14", "2026-12-20", "weekly");
    const stub = preview.stubs.find((item) => item.employeeId === employee.id);
    assert.ok(stub);
    const expected = calculatePayrollTax({
      taxableWages: stub.grossPay,
      payFrequency: "weekly",
      filingStatus: "married",
      multipleJobs: true,
      dependentsAmount: 2000,
      extraWithholding: extraWithholdingForPeriod(25),
      state: "TX",
      taxYear: 2026,
    });
    assert.equal(stub.federalWithholding, expected.federal);
    assert.equal(extraWithholdingForPeriod(25), 25);
  });

  it("purges companies only after retention_until and only when confirmed", async () => {
    const owner = await paidCompany("retain");
    await sql(
      `update companies set deleted_at = now(), retention_until = '2020-01-01T00:00:00.000Z' where id = $1`,
      [owner.companyId],
    );
    const skipped = await purgeExpiredCompanies({ confirm: false });
    assert.equal(skipped.purged, 0);
    const stillThere = await sql<{ id: number }>("select id from companies where id = $1", [owner.companyId]);
    assert.equal(stillThere.length, 1);
    const purged = await purgeExpiredCompanies({ confirm: true, now: new Date("2026-12-22T00:00:00.000Z") });
    assert.equal(purged.companyIds.includes(owner.companyId), true);
    const gone = await sql<{ id: number }>("select id from companies where id = $1", [owner.companyId]);
    assert.equal(gone.length, 0);
  });
});
