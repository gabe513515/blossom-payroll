import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { companyHasPaidAccess, paidSubscriptionStatus, saveSubscription } from "../src/lib/billing";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";

describe("payment before access", () => {
  it("does not treat pending, failed, or canceled subscriptions as paid", () => {
    assert.equal(paidSubscriptionStatus("pending_payment"), false);
    assert.equal(paidSubscriptionStatus("incomplete"), false);
    assert.equal(paidSubscriptionStatus("past_due"), false);
    assert.equal(paidSubscriptionStatus("canceled"), false);
    assert.equal(paidSubscriptionStatus("unpaid"), false);
    assert.equal(paidSubscriptionStatus("active"), true);
    assert.equal(paidSubscriptionStatus("trialing"), true);
  });

  it("creates a new company in pending_payment and keeps payroll locked", async () => {
    const company = await createCompany(
      `Unpaid Co ${Date.now()}`,
      `user:unpaid-${Date.now()}`,
      `unpaid-${Date.now()}@example.com`,
      "self",
      "office",
      "biweekly",
    );
    const row = (
      await sql<{ subscription_status: string; billing_exempt: boolean | number }>(
        "select subscription_status, billing_exempt from companies where id = $1",
        [company.id],
      )
    )[0];
    assert.equal(row.subscription_status, "pending_payment");
    assert.equal(Boolean(row.billing_exempt), false);
    assert.equal(await companyHasPaidAccess(company.id), false);
  });

  it("unlocks access only after checkout marks the subscription active", async () => {
    const company = await createCompany(
      `Paid Co ${Date.now()}`,
      `user:paid-${Date.now()}`,
      `paid-${Date.now()}@example.com`,
      "self",
      "retail",
      "weekly",
    );
    assert.equal(await companyHasPaidAccess(company.id), false);
    await saveSubscription({
      companyId: company.id,
      customerId: "cus_test",
      subscriptionId: "sub_test",
      planTier: "starter",
      status: "active",
      periodEnd: new Date(Date.now() + 86400000),
    });
    assert.equal(await companyHasPaidAccess(company.id), true);
  });

  it("keeps the company locked after a failed or canceled payment", async () => {
    const company = await createCompany(
      `Failed Co ${Date.now()}`,
      `user:failed-${Date.now()}`,
      `failed-${Date.now()}@example.com`,
      "self",
      "salon",
      "biweekly",
    );
    await saveSubscription({
      companyId: company.id,
      customerId: "cus_fail",
      subscriptionId: "sub_fail",
      planTier: "growth",
      status: "incomplete",
      periodEnd: null,
    });
    assert.equal(await companyHasPaidAccess(company.id), false);
    await saveSubscription({
      companyId: company.id,
      customerId: "cus_fail",
      subscriptionId: "sub_fail",
      planTier: "growth",
      status: "canceled",
      periodEnd: null,
    });
    assert.equal(await companyHasPaidAccess(company.id), false);
  });
});
