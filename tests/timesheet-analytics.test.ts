import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getAnalytics } from "../src/app/api/timesheet-analytics/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

async function cookieFor(email: string, name: string) {
  const { account } = await createPasswordAccount({
    name,
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: accountSub(account),
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("timesheet analytics", () => {
  it("returns live scheduled and actual hours for the sample company owner", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const response = await getAnalytics(
      new Request("http://127.0.0.1/api/timesheet-analytics?start=2026-12-14&end=2026-12-27", { headers: { cookie } }),
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      totals: { scheduledHours: number; actualHours: number; approvedHours: number };
      rows: Array<{ employeeId: number | null; actualHours: number }>;
      days: unknown[];
      attendance: { compliant: number; late: number; absent: number };
    };
    assert.equal(body.totals.scheduledHours > 0, true);
    assert.equal(body.totals.actualHours > 0, true);
    assert.equal(body.rows.length > 0, true);
    assert.equal(body.days.length, 14);
    assert.equal(body.attendance.compliant + body.attendance.late + body.attendance.absent > 0, true);
  });

  it("blocks employees from the analytics API", async () => {
    const email = `jordan.analytics.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 4 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Jordan Hale");
    const response = await getAnalytics(new Request("http://127.0.0.1/api/timesheet-analytics", { headers: { cookie } }));
    assert.equal(response.status, 403);
  });

  it("adds analytics to manager navigation and keeps employee names wired to the pay drawer", async () => {
    const page = await read("src/app/timesheet-analytics/page.tsx");
    const shell = await read("src/components/AppShell.tsx");
    assert.match(shell, /\/timesheet-analytics/);
    assert.match(page, /Timesheet analytics/);
    assert.match(page, /Download CSV/);
    assert.match(page, /EmployeeNameButton/);
    assert.match(page, /Payroll-ready hours/);
    assert.match(page, /router.replace\("\/clock"\)/);
  });

  it("keeps employee navigation to self-service essentials and hides analytics", async () => {
    const shell = await read("src/components/AppShell.tsx");
    const securityIndex = shell.indexOf('label: "My Security"');
    const employeeNav = shell.slice(Math.max(0, securityIndex - 420), securityIndex + 40);
    assert.match(employeeNav, /label: "Clock"/);
    assert.match(employeeNav, /label: "My HR"/);
    assert.match(employeeNav, /label: "My Pay"/);
    assert.match(employeeNav, /label: "My Schedule"/);
    assert.match(employeeNav, /label: "Benefits"/);
    assert.match(employeeNav, /label: "My Security"/);
    assert.doesNotMatch(employeeNav, /timesheet-analytics/);
    assert.doesNotMatch(employeeNav, /Analytics/);
    assert.doesNotMatch(employeeNav, /Write-ups/);
    assert.doesNotMatch(employeeNav, /Corrective Actions/);
    assert.doesNotMatch(employeeNav, /Maintenance/);
    assert.match(shell, /data-app-side-nav/);
    const security = await read("src/app/security/page.tsx");
    assert.match(security, /My Security/);
    assert.match(security, /Delegate status/);
  });
});
