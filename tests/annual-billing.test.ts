import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type Stripe from "stripe";
import { POST as startCheckout } from "../src/app/api/billing/checkout/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { companyHasPaidAccess } from "../src/lib/billing";
import {
  annualFromMonthlyPrice,
  parseBillingInterval,
  posAddonAmountCents,
  unitAmountForInterval,
} from "../src/lib/billing-interval";
import {
  checkoutIncludesPos,
  checkoutSessionCreateParams,
  fulfillPaidCheckoutSession,
  type CheckoutSessionInput,
} from "../src/lib/checkout";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { PLANS, planByTier } from "../src/lib/plans";
import { companyHasPosAccess, posAddonCheckoutParams, readPosCompany } from "../src/lib/pos-billing";
import { planPosTotals } from "../src/lib/pos-public";
import { createSessionCookie } from "../src/lib/session";

function baseInput(overrides: Partial<CheckoutSessionInput> = {}): CheckoutSessionInput {
  const plan = planByTier("starter");
  assert.ok(plan);
  return {
    origin: "https://blossompayroll.com",
    customerId: "cus_test",
    companyId: 42,
    plan,
    unitAmount: 4900,
    customPrice: false,
    customPricingNote: "",
    coupon: null,
    uiMode: "hosted",
    ...overrides,
  };
}

async function ownerSession(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Annual Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} Co`, accountSub(account), email, "self", "office", "biweekly");
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { company, cookie };
}

describe("annual billing prices", () => {
  it("defaults unknown intervals to month and prices annual plans at 10× monthly", () => {
    assert.equal(parseBillingInterval(undefined), "month");
    assert.equal(parseBillingInterval("week"), "month");
    assert.equal(parseBillingInterval("year"), "year");
    assert.deepEqual(
      PLANS.map((plan) => [plan.monthlyPrice, plan.annualPrice]),
      [
        [49, 490],
        [99, 990],
        [199, 1990],
      ],
    );
    assert.equal(annualFromMonthlyPrice(49), 490);
    assert.equal(unitAmountForInterval(4900, "year"), 49000);
    assert.equal(unitAmountForInterval(9900, "month"), 9900);
    assert.equal(posAddonAmountCents("month"), 10000);
    assert.equal(posAddonAmountCents("year"), 100000);
    assert.deepEqual(
      planPosTotals().map((row) => row.annualTotal),
      [1490, 1990, 2990],
    );
  });
});

describe("annual and bundled Checkout payloads", () => {
  it("keeps monthly Checkout as the default and still allows promotion codes", () => {
    const params = checkoutSessionCreateParams(baseInput());
    assert.equal(params.line_items?.[0]?.price_data?.unit_amount, 4900);
    assert.equal(params.line_items?.[0]?.price_data?.recurring?.interval, "month");
    assert.equal(params.metadata?.interval, "month");
    assert.equal(params.metadata?.include_pos, "false");
    assert.equal(params.allow_promotion_codes, true);
    assert.equal(params.line_items?.length, 1);
  });

  it("creates annual payroll Checkout at the 10-month price", () => {
    for (const plan of PLANS) {
      const params = checkoutSessionCreateParams(
        baseInput({
          plan,
          interval: "year",
          unitAmount: plan.annualPrice * 100,
        }),
      );
      assert.equal(params.line_items?.[0]?.price_data?.unit_amount, plan.annualPrice * 100);
      assert.equal(params.line_items?.[0]?.price_data?.recurring?.interval, "year");
      assert.equal(params.metadata?.interval, "year");
      assert.equal(params.allow_promotion_codes, true);
    }
  });

  it("bundles payroll and POS as two subscription line items", () => {
    const monthly = checkoutSessionCreateParams(baseInput({ includePos: true, interval: "month" }));
    assert.equal(monthly.line_items?.length, 2);
    assert.equal(monthly.line_items?.[1]?.price_data?.unit_amount, 10000);
    assert.equal(monthly.line_items?.[1]?.price_data?.recurring?.interval, "month");
    assert.equal(monthly.metadata?.include_pos, "true");
    assert.equal(monthly.metadata?.pos_interval, "month");
    assert.equal(checkoutIncludesPos(monthly.metadata as Stripe.Metadata), true);

    const annual = checkoutSessionCreateParams(
      baseInput({ includePos: true, interval: "year", unitAmount: 49000 }),
    );
    assert.equal(annual.line_items?.[0]?.price_data?.unit_amount, 49000);
    assert.equal(annual.line_items?.[1]?.price_data?.unit_amount, 100000);
    assert.equal(annual.line_items?.[0]?.price_data?.recurring?.interval, "year");
    assert.equal(annual.line_items?.[1]?.price_data?.recurring?.interval, "year");
    assert.equal(annual.metadata?.include_pos, "true");
    assert.equal(annual.metadata?.pos_interval, "year");
    assert.equal(annual.allow_promotion_codes, true);
  });

  it("creates annual POS add-on Checkout at $1,000/year", () => {
    const params = posAddonCheckoutParams({
      origin: "https://blossompayroll.com",
      customerId: "cus_pos",
      companyId: 3,
      uiMode: "hosted",
      interval: "year",
    });
    assert.equal(params.line_items?.[0]?.price_data?.unit_amount, 100000);
    assert.equal(params.line_items?.[0]?.price_data?.recurring?.interval, "year");
    assert.equal(params.metadata?.addon, "pos");
    assert.equal(params.metadata?.pos_interval, "year");
    assert.equal(params.allow_promotion_codes, true);
  });
});

describe("bundled $0 checkout fulfillment", () => {
  it("unlocks payroll and POS together after a no_payment_required bundled session", async () => {
    const { company } = await ownerSession("bundle-zero");
    assert.equal(await companyHasPaidAccess(company.id), false);
    const stripe = {
      checkout: {
        sessions: {
          retrieve: async () => ({
            id: "cs_bundle_zero",
            status: "complete",
            payment_status: "no_payment_required",
            metadata: {
              companyId: String(company.id),
              planTier: "growth",
              interval: "year",
              include_pos: "true",
              pos_interval: "year",
            },
            client_reference_id: String(company.id),
            customer: "cus_bundle",
            subscription: "sub_bundle",
            discounts: [
              {
                coupon: { id: "blossom-promo-adminkey12" },
                promotion_code: { code: "ADMINKEY12" },
              },
            ],
          }),
        },
      },
      subscriptions: {
        retrieve: async () => ({
          id: "sub_bundle",
          status: "incomplete",
          customer: "cus_bundle",
          metadata: {
            planTier: "growth",
            companyId: String(company.id),
            interval: "year",
            include_pos: "true",
            pos_interval: "year",
          },
          items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400 }] },
        }),
      },
      promotionCodes: {
        retrieve: async () => ({ code: "ADMINKEY12" }),
      },
    } as unknown as Stripe;

    const result = await fulfillPaidCheckoutSession({
      stripe,
      sessionId: "cs_bundle_zero",
      companyId: company.id,
    });
    assert.equal(result.paid, true);
    assert.equal(result.paymentStatus, "no_payment_required");
    assert.equal(await companyHasPaidAccess(company.id), true);
    const pos = await readPosCompany(company.id);
    assert.equal(companyHasPosAccess(pos), true);
    assert.equal(pos.posAddonActive, true);
    const row = (
      await sql<{ billing_interval: string; pos_billing_interval: string }>(
        "select billing_interval, pos_billing_interval from companies where id = $1",
        [company.id],
      )
    )[0];
    assert.equal(row.billing_interval, "year");
    assert.equal(row.pos_billing_interval, "year");
  });
});

describe("checkout interval defaults on the API", () => {
  it("still unlocks complimentary ADMINKEY12 checkout when interval is omitted", async () => {
    const { company, cookie } = await ownerSession("annual-admin");
    const checkout = await startCheckout(
      new Request("http://127.0.0.1/api/billing/checkout", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ planTier: "starter", promoCode: "ADMINKEY12", uiMode: "hosted" }),
      }),
    );
    assert.equal(checkout.status, 200);
    const payload = (await checkout.json()) as { unlocked?: boolean };
    assert.equal(payload.unlocked, true);
    assert.equal(await companyHasPaidAccess(company.id), true);
  });
});

describe("public annual pricing copy", () => {
  it("shows the Monthly / Annual toggle on homepage, POS, and billing", () => {
    const landing = readFileSync("src/components/LandingPage.tsx", "utf8");
    const pos = readFileSync("src/components/PosPublicPage.tsx", "utf8");
    const billing = readFileSync("src/components/BillingDesk.tsx", "utf8");
    const dashboard = readFileSync("src/components/HomeDashboard.tsx", "utf8");
    const upsell = readFileSync("src/components/PosUpsellCard.tsx", "utf8");
    assert.match(landing, /BillingIntervalToggle/);
    assert.match(landing, /Annual \(Save 2 Months\)|BillingIntervalToggle/);
    assert.match(pos, /BillingIntervalToggle/);
    assert.match(pos, /\$1,000\/yr/);
    assert.match(billing, /BillingIntervalToggle/);
    assert.match(billing, /Add Blossom POS \+ Food Waste Bin Charts \(\+\$100\/mo or \+\$1,000\/yr\)/);
    assert.match(billing, /includePos/);
    assert.match(dashboard, /PosUpsellCard/);
    assert.match(dashboard, /access.role === "admin"/);
    assert.match(upsell, /\/billing\?bundle=pos/);
    assert.match(upsell, /sessionStorage/);
    assert.equal(upsell.includes("employee"), false);
  });
});
