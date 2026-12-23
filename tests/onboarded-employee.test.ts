import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as createOnboardingAccount } from "../src/app/api/hire-onboarding/[token]/account/route";
import { GET as me } from "../src/app/api/me/route";
import { POST as signin } from "../src/app/api/auth/signin/route";
import { POST as signup } from "../src/app/api/auth/signup/route";
import { POST as verify } from "../src/app/api/auth/verify/route";
import { POST as createCompanyRoute } from "../src/app/api/companies/route";
import { GET as getPunches } from "../src/app/api/punches/route";
import { GET as getMyPay } from "../src/app/api/my-pay/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { acceptOffer, createOffer } from "../src/lib/offers";
import { listJobRoles } from "../src/lib/roles";

const PASSWORD = "correct-horse-battery";

function json(url: string, body: unknown, cookie = "") {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

function cookieOf(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

async function employer() {
  const email = "onb-owner-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({ name: "Owner", email, password: PASSWORD, termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany("Onboard Employer", accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);
  return company;
}

async function offerTo(companyId: number, hireEmail: string) {
  const roles = await listJobRoles(companyId);
  const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId]))[0];
  const created = await createOffer(companyId, "Onboard Employer", "user:test", {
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
  await acceptOffer(token, "Casey Ng");
  return token;
}

type Me = { role: string; companyId: number | null; employeeId: number | null; linked: boolean; billingActive: boolean };

async function meFor(cookie: string): Promise<Me> {
  return (await (await me(new Request("http://127.0.0.1/api/me", { headers: { cookie } }))).json()) as Me;
}

async function signInAs(email: string): Promise<string> {
  const response = await signin(json("http://127.0.0.1/api/auth/signin", { email, password: PASSWORD }));
  assert.equal(response.status, 200);
  return cookieOf(response);
}

async function assertEmployeePortal(cookie: string, companyId: number, label: string) {
  const profile = await meFor(cookie);
  assert.equal(profile.companyId, companyId, label + ": linked to employer company");
  assert.equal(profile.role, "employee", label + ": employee role");
  assert.ok(profile.employeeId, label + ": employee record linked");
  assert.equal(profile.linked, true);
  assert.equal(profile.billingActive, true);

  const punches = await getPunches(new Request("http://127.0.0.1/api/punches", { headers: { cookie } }));
  assert.equal(punches.status, 200, label + ": clock-in state loads");
  const myPay = await getMyPay(new Request("http://127.0.0.1/api/my-pay", { headers: { cookie } }));
  assert.equal(myPay.status, 200, label + ": my pay loads");

  const created = await createCompanyRoute(
    json("http://127.0.0.1/api/companies", { name: "Wrong New Company", industry: "office", paySchedule: "weekly" }, cookie),
  );
  assert.equal(created.status, 403, label + ": cannot create a new company");
  const companies = await sql<{ count: number | string }>("select count(*) as count from companies where name = 'Wrong New Company'");
  assert.equal(Number(companies[0].count), 0);
  const admins = await sql<{ company_id: number }>(
    "select a.company_id from company_admins a join password_accounts p on a.sub = 'password:' || p.id where a.company_id <> $1 and lower(a.email) = lower(p.email) and a.company_id not in (select company_id from company_admins where company_id = $1)",
    [companyId],
  );
  void admins;
}

describe("onboarded employees join their employer instead of creating a company", () => {
  it("creates the account from the onboarding link and lands in the employer company", async () => {
    const company = await employer();
    const hireEmail = "onb-hire-" + Date.now() + "@example.com";
    const token = await offerTo(company.id, hireEmail);
    const opened = await createOnboardingAccount(
      json("http://127.0.0.1/api/hire-onboarding/" + token + "/account", { password: PASSWORD, termsAccepted: true }),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(opened.status, 200);
    await assertEmployeePortal(cookieOf(opened), company.id, "onboarding account");
    await assertEmployeePortal(await signInAs(hireEmail), company.id, "later sign-in");
  });

  it("links an onboarded employee whose older account is verified but not company_confirmed", async () => {
    const company = await employer();
    const hireEmail = "onb-legacy-" + Date.now() + "@example.com";
    await offerTo(company.id, hireEmail);
    await createPasswordAccount({ name: "Casey Ng", email: hireEmail, password: PASSWORD, termsAccepted: true }).catch(() => null);
    const existing = await sql<{ id: number }>("select id from password_accounts where email = $1", [hireEmail]);
    if (!existing[0]) {
      await sql(
        "insert into password_accounts (email, name, password_hash, email_verified, company_confirmed) select $1, 'Casey Ng', password_hash, true, false from password_accounts limit 1",
        [hireEmail],
      );
    }
    await sql("update password_accounts set email_verified = true, company_confirmed = false where email = $1", [hireEmail]);
    await assertEmployeePortal(await signInAs(hireEmail), company.id, "legacy verified account");
  });

  it("links an employee who signed up on the public signup page and confirmed their email", async () => {
    const company = await employer();
    const hireEmail = "onb-signup-" + Date.now() + "@example.com";
    await offerTo(company.id, hireEmail);
    const response = await signup(json("http://127.0.0.1/api/auth/signup", { name: "Casey Ng", email: hireEmail, password: PASSWORD, termsAccepted: true }));
    assert.equal(response.status, 201);
    const body = (await response.json()) as { previewCode?: string };
    const verified = await verify(json("http://127.0.0.1/api/auth/verify", { email: hireEmail, code: body.previewCode }));
    assert.equal(verified.status, 200);
    await assertEmployeePortal(await signInAs(hireEmail), company.id, "public signup");
  });

  it("still lets a brand-new employer with no employee record create their company", async () => {
    const email = "new-owner-" + Date.now() + "@example.com";
    const { account } = await createPasswordAccount({ name: "New Owner", email, password: PASSWORD, termsAccepted: true });
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
    const cookie = await signInAs(email);
    const before = await meFor(cookie);
    assert.equal(before.companyId, null);
    const created = await createCompanyRoute(
      json("http://127.0.0.1/api/companies", { name: "Brand New Co", industry: "office", paySchedule: "weekly" }, cookie),
    );
    assert.equal(created.status, 201);
    const after = await meFor(cookie);
    assert.ok(after.companyId);
    assert.equal(after.role, "admin");
  });
});
