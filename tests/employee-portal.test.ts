import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { GET as getMe } from "../src/app/api/me/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

async function verifiedAccount(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Portal Tester",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { email, sub: accountSub(account), cookie };
}

async function me(cookie: string) {
  const response = await getMe(new Request("http://127.0.0.1/api/me", { headers: { cookie } }));
  return (await response.json()) as { role?: string; companyId?: number | null; employeeId?: number | null; billingActive?: boolean };
}

const read = (rel: string) => readFile(path.join(process.cwd(), rel), "utf8");

describe("employee portal", () => {
  it("links an invited employee to their employer instead of leaving them without a company", async () => {
    const owner = await verifiedAccount("portal-owner");
    const company = await createCompany("Portal Co " + Date.now(), owner.sub, owner.email, "self", "office", "weekly");
    await sql("update companies set subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);

    const staff = await verifiedAccount("portal-staff");
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
    await sql(
      `insert into employees
        (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
       values ($1, 'Pat', 'Worker', 'Crew', $2, 15, 0, 0, 'weekly', 'staff', 'employee', '', $3, '2026-01-05', 'active')`,
      [company.id, department.id, staff.email],
    );

    const viewer = await me(staff.cookie);
    assert.equal(viewer.role, "employee");
    assert.equal(viewer.companyId, company.id);
    assert.ok(viewer.employeeId);
  });

  it("marks an account with no employer link as unlinked, and the UI never forces company creation", async () => {
    const person = await verifiedAccount("portal-unlinked");
    const viewer = await me(person.cookie);
    assert.equal(viewer.companyId ?? null, null);

    const access = await read("src/components/AccessProvider.tsx");
    assert.match(access, /<EmployeeAccountGate/);
    assert.match(access, /Employees never create a company/);
    assert.match(access, /I am an employer, create my company/);
    // Only owners are sent to employer billing.
    assert.match(access, /const owner = access\.role === "admin" \|\| access\.firm;/);
  });

  it("offers a visible Employee Portal entry on the homepage, footer, and sign-in screens", async () => {
    for (const rel of ["src/components/LandingPage.tsx", "src/components/PublicFooter.tsx", "src/components/SignInScreen.tsx"]) {
      assert.match(await read(rel), /href="\/employee"/, rel);
    }
    const portal = await read("src/app/employee/page.tsx");
    assert.match(portal, /\/signin\?portal=employee/);
    assert.match(portal, /You do not create a company/);
    const signin = await read("src/components/SignInScreen.tsx");
    assert.match(signin, /Employee Portal sign in/);
    assert.match(signin, /signup && !employeePortal \? \(/);
  });
});
