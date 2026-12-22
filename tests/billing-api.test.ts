import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getEmployees } from "../src/app/api/employees/route";
import { GET as getTimesheets } from "../src/app/api/timesheets/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { saveSubscription } from "../src/lib/billing";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

async function signedInRequest(url: string, cookie: string): Promise<Request> {
  return new Request(url, { headers: { cookie } });
}

describe("unpaid API paywall", () => {
  it("blocks payroll APIs with 402 until payment is active, then unlocks", async () => {
    const email = `paywall-${Date.now()}@example.com`;
    const { account } = await createPasswordAccount({
      name: "Paywall Owner",
      email,
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
    const company = await createCompany("Paywall Co", accountSub(account), email, "self", "office", "biweekly");
    const cookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    });
    const cookieHeader = cookie.split(";")[0];

    const unpaidEmployees = await getEmployees(await signedInRequest("http://127.0.0.1/api/employees", cookieHeader));
    const unpaidTimesheets = await getTimesheets(await signedInRequest("http://127.0.0.1/api/timesheets", cookieHeader));
    assert.equal(unpaidEmployees.status, 402);
    assert.equal(unpaidTimesheets.status, 402);
    const unpaidBody = (await unpaidEmployees.json()) as { code?: string };
    assert.equal(unpaidBody.code, "payment_required");

    await saveSubscription({
      companyId: company.id,
      customerId: "cus_api",
      subscriptionId: "sub_api",
      planTier: "starter",
      status: "canceled",
      periodEnd: null,
    });
    const canceled = await getEmployees(await signedInRequest("http://127.0.0.1/api/employees", cookieHeader));
    assert.equal(canceled.status, 402);

    await saveSubscription({
      companyId: company.id,
      customerId: "cus_api",
      subscriptionId: "sub_api",
      planTier: "starter",
      status: "active",
      periodEnd: new Date(Date.now() + 86400000),
    });
    const paid = await getEmployees(await signedInRequest("http://127.0.0.1/api/employees", cookieHeader));
    assert.equal(paid.status, 200);
  });
});
