import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as saveDetails } from "../src/app/api/hire-onboarding/[token]/details/route";
import { GET as getRecord } from "../src/app/api/employees/[id]/record/route";
import { PATCH as saveDeposit } from "../src/app/api/deposit/route";
import { POST as signin } from "../src/app/api/auth/signin/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { acceptOffer, createOffer, ACH_AUTHORIZATION_VERSION } from "../src/lib/offers";
import { listJobRoles } from "../src/lib/roles";

const PASSWORD = "correct-horse-battery";

function json(url: string, body: unknown, method = "POST", headers: Record<string, string> = {}) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function employer() {
  const email = "ach-owner-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const { account } = await createPasswordAccount({ name: "Owner", email, password: PASSWORD, termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany("ACH Employer", accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true where id = $1", [company.id]);
  const signed = await signin(json("http://127.0.0.1/api/auth/signin", { email, password: PASSWORD }));
  assert.equal(signed.status, 200);
  const cookie = (signed.headers.get("set-cookie") ?? "").split(";")[0];
  return { company, cookie };
}

async function offerTo(companyId: number) {
  const hireEmail = "ach-hire-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + "@example.com";
  const roles = await listJobRoles(companyId);
  const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId]))[0];
  const created = await createOffer(companyId, "ACH Employer", "user:test", {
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
  const row = (await sql<{ employee_id: number }>("select employee_id from hire_offers where company_id = $1 and lower(email) = $2", [companyId, hireEmail]))[0];
  return { token, employeeId: Number(row.employee_id) };
}

const baseDetails = {
  phone: "432-555-0100",
  addressLine1: "100 Main St",
  addressLine2: "",
  city: "Midland",
  state: "TX",
  postalCode: "79701",
  emergencyName: "Alex Ng",
  emergencyPhone: "432-555-0101",
  emergencyRelation: "Sibling",
  w4FilingStatus: "single",
  w4ExtraWithholding: 0,
  bankName: "",
  bankRouting: "",
  bankAccount: "",
  bankAccountType: "checking",
};

const bank = { bankName: "Test Bank", bankRouting: "111000025", bankAccount: "123456789", bankAccountType: "checking" };

function details(token: string, body: Record<string, unknown>) {
  return saveDetails(json("http://127.0.0.1/api/hire-onboarding/" + token + "/details", body, "POST", { "x-forwarded-for": "198.51.100.7" }), {
    params: Promise.resolve({ token }),
  });
}

type AchRow = {
  bank_last4: string;
  ach_authorized_at: string | null;
  ach_authorized_version: string | null;
  ach_authorized_ip: string | null;
};

async function achRow(employeeId: number): Promise<AchRow> {
  return (
    await sql<AchRow>(
      "select bank_last4, ach_authorized_at::text as ach_authorized_at, ach_authorized_version, ach_authorized_ip from employees where id = $1",
      [employeeId],
    )
  )[0];
}

describe("ACH direct-deposit consent audit trail", () => {
  it("rejects bank details without achAuthorized on the server and stores nothing", async () => {
    const { company } = await employer();
    const { token, employeeId } = await offerTo(company.id);
    for (const extra of [{}, { achAuthorized: false }, { achAuthorized: "true" }]) {
      const response = await details(token, { ...baseDetails, ...bank, ...extra });
      assert.equal(response.status, 400, JSON.stringify(extra));
      const body = (await response.json()) as { error?: string };
      assert.match(body.error ?? "", /ACH authorization/);
    }
    const row = await achRow(employeeId);
    assert.equal(row.bank_last4 ?? "", "");
    assert.equal(row.ach_authorized_at, null);
  });

  it("saves bank details with achAuthorized and records time, version, and IP", async () => {
    const { company, cookie } = await employer();
    const { token, employeeId } = await offerTo(company.id);
    const before = Date.now();
    const response = await details(token, { ...baseDetails, ...bank, achAuthorized: true });
    assert.equal(response.status, 200, await response.clone().text());
    const row = await achRow(employeeId);
    assert.equal(row.bank_last4, "6789");
    assert.ok(row.ach_authorized_at, "timestamp recorded");
    assert.equal(row.ach_authorized_version, ACH_AUTHORIZATION_VERSION);
    assert.equal(row.ach_authorized_ip, "198.51.100.7");
    const stamped = new Date(row.ach_authorized_at!.includes("T") ? row.ach_authorized_at! : row.ach_authorized_at!.replace(" ", "T") + "Z").getTime();
    assert.ok(Number.isNaN(stamped) || stamped >= before - 24 * 3600 * 1000);

    const record = await getRecord(new Request("http://127.0.0.1/api/employees/" + employeeId + "/record", { headers: { cookie } }), {
      params: Promise.resolve({ id: String(employeeId) }),
    });
    assert.equal(record.status, 200);
    const data = (await record.json()) as { employee: { achAuthorizedAt?: string | null; achAuthorizedVersion?: string } };
    assert.ok(data.employee.achAuthorizedAt, "employer record exposes consent time");
    assert.equal(data.employee.achAuthorizedVersion, ACH_AUTHORIZATION_VERSION);
  });

  it("still saves onboarding without bank details and without achAuthorized", async () => {
    const { company } = await employer();
    const { token, employeeId } = await offerTo(company.id);
    const response = await details(token, { ...baseDetails });
    assert.equal(response.status, 200, await response.clone().text());
    const row = await achRow(employeeId);
    assert.equal(row.ach_authorized_at, null);
  });

  it("rejects a 9-digit routing number that fails the ABA checksum", async () => {
    const { company } = await employer();
    const { token } = await offerTo(company.id);
    const response = await details(token, { ...baseDetails, ...bank, bankRouting: "123456789", achAuthorized: true });
    assert.equal(response.status, 400);
    assert.match(((await response.json()) as { error?: string }).error ?? "", /Routing number/);
  });

  it("clears the recorded authorization when bank details are replaced later", async () => {
    const { company, cookie } = await employer();
    const { token, employeeId } = await offerTo(company.id);
    assert.equal((await details(token, { ...baseDetails, ...bank, achAuthorized: true })).status, 200);
    assert.ok((await achRow(employeeId)).ach_authorized_at);
    const changed = await saveDeposit(
      json("http://127.0.0.1/api/deposit", { employeeId, bankRouting: "021000021", bankAccount: "987654321", bankAccountType: "savings" }, "PATCH", { cookie }),
    );
    assert.equal(changed.status, 200, await changed.clone().text());
    const row = await achRow(employeeId);
    assert.equal(row.bank_last4, "4321");
    assert.equal(row.ach_authorized_at, null);
    assert.equal(row.ach_authorized_version, null);
  });
});
