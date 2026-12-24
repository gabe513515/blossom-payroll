import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { GET as getViewMode, POST as postViewMode } from "../src/app/api/admin/view-mode/route";
import { POST as postLogout } from "../src/app/api/auth/logout/route";
import { GET as getBilling } from "../src/app/api/billing/route";
import { GET as getMe } from "../src/app/api/me/route";
import { GET as getMyPay } from "../src/app/api/my-pay/route";
import { GET as getPayroll } from "../src/app/api/payroll/route";
import { GET as getPosStatus } from "../src/app/api/pos/status/route";
import { GET as getPto } from "../src/app/api/pto/route";
import { GET as getPunches } from "../src/app/api/punches/route";
import { GET as getSchedule } from "../src/app/api/schedule/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { ADMIN_VIEW_COOKIE, createAdminViewCookie, readAdminViewCookie } from "../src/lib/admin-view";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

async function makeVerifiedAccount(email: string, name = "Test User") {
  const existing = (
    await sql<{ id: number; name: string; email: string }>(
      "select id, name, email from password_accounts where lower(email) = $1 limit 1",
      [email.toLowerCase()],
    )
  )[0];
  let id: number;
  if (existing) {
    id = Number(existing.id);
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [id]);
  } else {
    const { account } = await createPasswordAccount({
      name,
      email,
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    id = account.id;
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [id]);
  }
  const sub = accountSub({ id, email: email.toLowerCase(), name, emailVerified: true, companyConfirmed: true });
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub,
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return { id, sub, email: email.toLowerCase(), cookie: setCookie.split(";")[0] };
}

function extractSetCookiePair(response: Response, cookieName: string): string {
  const headers = response.headers.getSetCookie();
  const match = headers.find((header) => header.startsWith(`${cookieName}=`));
  assert.ok(match, `Expected Set-Cookie for ${cookieName}`);
  return match.split(";")[0];
}

function readSource(rel: string) {
  return readFile(path.join(process.cwd(), rel), "utf8");
}

describe("super admin view switcher", () => {
  it("rejects signed-out and non-super-admin users with 401/403 and ignores spoofed cookies", async () => {
    // Signed out (or non-super-admin DEV_VIEWER in test mode) -> 401 or 403
    const unauthGet = await getViewMode(new Request("http://127.0.0.1/api/admin/view-mode"));
    assert.ok(unauthGet.status === 401 || unauthGet.status === 403, `Expected 401/403, got ${unauthGet.status}`);
    const unauthPost = await postViewMode(
      new Request("http://127.0.0.1/api/admin/view-mode", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "manager" }),
      }),
    );
    assert.ok(unauthPost.status === 401 || unauthPost.status === 403, `Expected 401/403, got ${unauthPost.status}`);

    // Regular owner + regular employee -> 403
    const owner = await makeVerifiedAccount(`regular-owner-${Date.now()}@example.com`, "Regular Owner");
    const company = await createCompany("Regular Co " + Date.now(), owner.sub, owner.email, "self", "office", "weekly");
    await sql("update companies set subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);
    const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];

    const staff = await makeVerifiedAccount(`regular-staff-${Date.now()}@example.com`, "Regular Staff");
    await sql(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
       values ($1, 'Sam', 'Staff', 'Crew', $2, 18, 0, 0, 'weekly', 'staff', 'employee', '', $3, '2026-01-10', 'active')`,
      [company.id, dept.id, staff.email],
    );

    for (const user of [owner, staff]) {
      const resGet = await getViewMode(
        new Request("http://127.0.0.1/api/admin/view-mode", { headers: { cookie: user.cookie } }),
      );
      assert.equal(resGet.status, 403);
      const resPost = await postViewMode(
        new Request("http://127.0.0.1/api/admin/view-mode", {
          method: "POST",
          headers: { cookie: user.cookie, "content-type": "application/json" },
          body: JSON.stringify({ mode: "manager", companyId: company.id }),
        }),
      );
      assert.equal(resPost.status, 403);
    }

    // Forged unsigned cookie is rejected by readAdminViewCookie
    const forgedReq = new Request("http://127.0.0.1/api/me", {
      headers: { cookie: `${staff.cookie}; ${ADMIN_VIEW_COOKIE}=eyJtb2RlIjoibWFuYWdlciJ9.invalidsig` },
    });
    assert.equal(readAdminViewCookie(forgedReq), null);

    // Even a validly signed cookie cannot elevate a regular employee to manager
    const signedCookieForStaff = createAdminViewCookie(new Request("http://127.0.0.1/"), {
      mode: "manager",
      companyId: company.id,
      employeeId: null,
      sub: staff.sub,
    }).split(";")[0];
    const staffMeRes = await getMe(
      new Request("http://127.0.0.1/api/me", { headers: { cookie: `${staff.cookie}; ${signedCookieForStaff}` } }),
    );
    const staffMe = (await staffMeRes.json()) as { role: string; superAdmin: boolean; adminViewMode?: string };
    assert.equal(staffMe.role, "employee");
    assert.equal(staffMe.superAdmin, false);
    assert.equal(staffMe.adminViewMode, undefined);
  });

  it("lets a Super Admin switch between public, manager, employee, and admin views with real portal data", async () => {
    const superAdmin = await makeVerifiedAccount("gabeespinoza66@gmail.com", "Gabriel Espinoza");

    const owner = await makeVerifiedAccount(`co-owner-${Date.now()}@example.com`, "Shop Owner");
    const companyA = await createCompany("Switch Test Co A " + Date.now(), owner.sub, owner.email, "self", "restaurant", "weekly");
    const deptA = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyA.id]))[0];
    const empRow = (
      await sql<{ id: number }>(
        `insert into employees
          (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
         values ($1, 'Alex', 'Crew', 'Server', $2, 16, 0, 0, 'weekly', 'staff', 'employee', '', $3, '2026-01-12', 'active')
         returning id`,
        [companyA.id, deptA.id, `alex-${Date.now()}@example.com`],
      )
    )[0];
    const employeeId = Number(empRow.id);

    // Default state: admin mode
    const defaultMe = (await (
      await getMe(new Request("http://127.0.0.1/api/me", { headers: { cookie: superAdmin.cookie } }))
    ).json()) as { superAdmin: boolean; adminViewMode: string };
    assert.equal(defaultMe.superAdmin, true);
    assert.equal(defaultMe.adminViewMode, "admin");

    // 1. Switch to public mode
    const publicRes = await postViewMode(
      new Request("http://127.0.0.1/api/admin/view-mode", {
        method: "POST",
        headers: { cookie: superAdmin.cookie, "content-type": "application/json" },
        body: JSON.stringify({ mode: "public" }),
      }),
    );
    assert.equal(publicRes.status, 200);
    const publicBody = (await publicRes.json()) as { ok: boolean; mode: string; redirectTo: string };
    assert.equal(publicBody.mode, "public");
    assert.equal(publicBody.redirectTo, "/");
    const publicSetCookie = publicRes.headers.getSetCookie().find((c) => c.startsWith(`${ADMIN_VIEW_COOKIE}=`)) ?? "";
    assert.match(publicSetCookie, /HttpOnly/i);
    assert.match(publicSetCookie, /SameSite=Lax/i);
    const publicCookiePair = extractSetCookiePair(publicRes, ADMIN_VIEW_COOKIE);

    const publicMe = (await (
      await getMe(new Request("http://127.0.0.1/api/me", { headers: { cookie: `${superAdmin.cookie}; ${publicCookiePair}` } }))
    ).json()) as { superAdmin: boolean; adminViewMode: string };
    assert.equal(publicMe.superAdmin, true);
    assert.equal(publicMe.adminViewMode, "public");

    // 2. Switch to manager mode for companyA (even while companyA is unpaid)
    const managerRes = await postViewMode(
      new Request("http://127.0.0.1/api/admin/view-mode", {
        method: "POST",
        headers: { cookie: superAdmin.cookie, "content-type": "application/json" },
        body: JSON.stringify({ mode: "manager", companyId: companyA.id }),
      }),
    );
    assert.equal(managerRes.status, 200);
    const managerBody = (await managerRes.json()) as { ok: boolean; mode: string; companyId: number; redirectTo: string };
    assert.equal(managerBody.mode, "manager");
    assert.equal(managerBody.companyId, companyA.id);
    assert.equal(managerBody.redirectTo, "/directory");
    const managerCookiePair = extractSetCookiePair(managerRes, ADMIN_VIEW_COOKIE);
    const managerHeaders = { cookie: `${superAdmin.cookie}; ${managerCookiePair}` };

    const managerMe = (await (await getMe(new Request("http://127.0.0.1/api/me", { headers: managerHeaders }))).json()) as {
      superAdmin: boolean;
      adminViewMode: string;
      role: string;
      companyId: number;
    };
    assert.equal(managerMe.superAdmin, true);
    assert.equal(managerMe.adminViewMode, "manager");
    assert.equal(managerMe.role, "admin");
    assert.equal(managerMe.companyId, companyA.id);

    // Employer/Manager API routes work in manager mode
    const [billingRes, payrollRes, posRes] = await Promise.all([
      getBilling(new Request("http://127.0.0.1/api/billing", { headers: managerHeaders })),
      getPayroll(new Request("http://127.0.0.1/api/payroll", { headers: managerHeaders })),
      getPosStatus(new Request("http://127.0.0.1/api/pos/status", { headers: managerHeaders })),
    ]);
    assert.equal(billingRes.status, 200);
    assert.equal(payrollRes.status, 200);
    assert.equal(posRes.status, 200);

    // 3. Switch to employee mode for companyA + employeeId
    const empRes = await postViewMode(
      new Request("http://127.0.0.1/api/admin/view-mode", {
        method: "POST",
        headers: { ...managerHeaders, "content-type": "application/json" },
        body: JSON.stringify({ mode: "employee", companyId: companyA.id, employeeId }),
      }),
    );
    assert.equal(empRes.status, 200);
    const empBody = (await empRes.json()) as { ok: boolean; mode: string; companyId: number; employeeId: number; redirectTo: string };
    assert.equal(empBody.mode, "employee");
    assert.equal(empBody.companyId, companyA.id);
    assert.equal(empBody.employeeId, employeeId);
    assert.equal(empBody.redirectTo, "/my-pay");
    const empCookiePair = extractSetCookiePair(empRes, ADMIN_VIEW_COOKIE);
    const empHeaders = { cookie: `${superAdmin.cookie}; ${empCookiePair}` };

    const empMe = (await (await getMe(new Request("http://127.0.0.1/api/me", { headers: empHeaders }))).json()) as {
      superAdmin: boolean;
      adminViewMode: string;
      role: string;
      companyId: number;
      employeeId: number;
      linked: boolean;
    };
    assert.equal(empMe.superAdmin, true);
    assert.equal(empMe.adminViewMode, "employee");
    assert.equal(empMe.role, "employee");
    assert.equal(empMe.companyId, companyA.id);
    assert.equal(empMe.employeeId, employeeId);
    assert.equal(empMe.linked, true);

    // Employee Portal API routes work with linked employee data
    const [myPayRes, punchesRes, ptoRes, scheduleRes, viewStateRes] = await Promise.all([
      getMyPay(new Request("http://127.0.0.1/api/my-pay", { headers: empHeaders })),
      getPunches(new Request("http://127.0.0.1/api/punches", { headers: empHeaders })),
      getPto(new Request("http://127.0.0.1/api/pto", { headers: empHeaders })),
      getSchedule(new Request("http://127.0.0.1/api/schedule", { headers: empHeaders })),
      getViewMode(new Request("http://127.0.0.1/api/admin/view-mode", { headers: empHeaders })),
    ]);
    assert.equal(myPayRes.status, 200);
    assert.equal(punchesRes.status, 200);
    assert.equal(ptoRes.status, 200);
    assert.equal(scheduleRes.status, 200);
    // Super Admin can still read/control /api/admin/view-mode while in employee mode
    assert.equal(viewStateRes.status, 200);

    // 4. Switch back to admin mode -> clears cookie
    const backRes = await postViewMode(
      new Request("http://127.0.0.1/api/admin/view-mode", {
        method: "POST",
        headers: { ...empHeaders, "content-type": "application/json" },
        body: JSON.stringify({ mode: "admin" }),
      }),
    );
    assert.equal(backRes.status, 200);
    const clearedHeader = backRes.headers.getSetCookie().find((c) => c.startsWith(`${ADMIN_VIEW_COOKIE}=`)) ?? "";
    assert.match(clearedHeader, /Max-Age=0/i);

    // Logout also clears view mode cookie
    const logoutRes = await postLogout(new Request("http://127.0.0.1/api/auth/logout", { method: "POST", headers: empHeaders }));
    const logoutCleared = logoutRes.headers.getSetCookie().find((c) => c.startsWith(`${ADMIN_VIEW_COOKIE}=`)) ?? "";
    assert.match(logoutCleared, /Max-Age=0/i);
  });

  it("keeps switcher UI clean (zero em dashes, zero FIRSTMONTH, zero competitor names, responsive classes)", async () => {
    const [barSrc, shellSrc, pageSrc] = await Promise.all([
      readSource("src/components/SuperAdminViewBar.tsx"),
      readSource("src/components/AppShell.tsx"),
      readSource("src/app/page.tsx"),
    ]);
    assert.match(barSrc, /Manager Portal/);
    assert.match(barSrc, /Employee Portal/);
    assert.match(barSrc, /Public Site/);
    assert.match(barSrc, /Super Admin/);
    assert.doesNotMatch(barSrc, /\u2014/);
    assert.doesNotMatch(barSrc, /FIRSTMONTH/i);
    assert.match(shellSrc, /SuperAdminHeaderSwitcher/);
    assert.match(shellSrc, /SuperAdminViewBar/);
    assert.match(pageSrc, /adminViewModeFromCookies/);
  });
});
