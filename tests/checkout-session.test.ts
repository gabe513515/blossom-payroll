import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as startCheckout } from "../src/app/api/billing/checkout/route";
import { GET as getEmployees } from "../src/app/api/employees/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { companyHasPaidAccess, stripeCouponDuration } from "../src/lib/billing";
import {
  SAAS_BUSINESS_TAX_CODE,
  checkoutSessionCreateParams,
  type CheckoutSessionInput,
} from "../src/lib/checkout";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { planByTier } from "../src/lib/plans";
import { lookupPromoCode, normalizePromoCode } from "../src/lib/promo";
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

describe("Stripe Checkout session payload", () => {
  it("sets the SaaS business tax code and disables Managed Payments", () => {
    const params = checkoutSessionCreateParams(baseInput());
    const product = params.line_items?.[0]?.price_data?.product_data;
    assert.equal(product?.tax_code, "txcd_10103001");
    assert.equal(product?.tax_code, SAAS_BUSINESS_TAX_CODE);
    assert.deepEqual(params.managed_payments, { enabled: false });
    assert.equal(params.mode, "subscription");
    assert.equal(params.allow_promotion_codes, true);
  });

  it("uses hosted Checkout redirect URLs for Starter, Growth, and Scale", () => {
    for (const tier of ["starter", "growth", "scale"] as const) {
      const plan = planByTier(tier);
      assert.ok(plan);
      const params = checkoutSessionCreateParams(
        baseInput({
          plan,
          unitAmount: Math.round(plan.monthlyPrice * 100),
          uiMode: "hosted",
        }),
      );
      assert.equal(params.ui_mode, "hosted_page");
      assert.equal(
        params.success_url,
        "https://blossompayroll.com/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      );
      assert.equal(params.cancel_url, "https://blossompayroll.com/billing?checkout=cancel");
      assert.equal(params.return_url, undefined);
      assert.equal(params.line_items?.[0]?.price_data?.unit_amount, Math.round(plan.monthlyPrice * 100));
      assert.equal(params.line_items?.[0]?.price_data?.product_data?.tax_code, "txcd_10103001");
      assert.deepEqual(params.managed_payments, { enabled: false });
    }
  });

  it("uses embedded_page and a return URL for in-app Checkout", () => {
    const params = checkoutSessionCreateParams(baseInput({ uiMode: "embedded" }));
    assert.equal(params.ui_mode, "embedded_page");
    assert.equal(
      params.return_url,
      "https://blossompayroll.com/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}",
    );
    assert.equal(params.success_url, undefined);
    assert.equal(params.cancel_url, undefined);
    assert.equal(params.line_items?.[0]?.price_data?.product_data?.tax_code, "txcd_10103001");
    assert.deepEqual(params.managed_payments, { enabled: false });
  });

  it("keeps tax code and Managed Payments off for custom prices and promo coupons", () => {
    const custom = checkoutSessionCreateParams(
      baseInput({
        customPrice: true,
        customPricingNote: "Founder rate",
        unitAmount: 2500,
      }),
    );
    assert.equal(custom.line_items?.[0]?.price_data?.unit_amount, 2500);
    assert.equal(custom.line_items?.[0]?.price_data?.product_data?.tax_code, "txcd_10103001");
    assert.deepEqual(custom.managed_payments, { enabled: false });
    assert.equal(custom.allow_promotion_codes, true);

    const promo = checkoutSessionCreateParams(baseInput({ coupon: "blossom-promo-save20" }));
    assert.deepEqual(promo.discounts, [{ coupon: "blossom-promo-save20" }]);
    assert.equal(promo.allow_promotion_codes, undefined);
    assert.equal(promo.line_items?.[0]?.price_data?.product_data?.tax_code, "txcd_10103001");
    assert.deepEqual(promo.managed_payments, { enabled: false });
  });

  it("maps promo duration onto Stripe coupons", () => {
    assert.equal(stripeCouponDuration("forever"), "forever");
    assert.equal(stripeCouponDuration("once"), "once");
    assert.equal(stripeCouponDuration(""), "once");
  });
});

describe("ADMINKEY12 complimentary unlock", () => {
  it("normalizes adminkey12 and stores a 100% forever promo", async () => {
    assert.equal(normalizePromoCode("adminkey12"), "ADMINKEY12");
    const promo = await lookupPromoCode("adminkey12");
    assert.equal(promo?.code, "ADMINKEY12");
    assert.equal(promo?.percentOff, 100);
    assert.equal(promo?.duration, "forever");
    assert.equal(promo?.note, "Founder complimentary full-access promo code");
  });

  it("unlocks payroll immediately with no Stripe charge", async () => {
    const email = `adminkey-${Date.now()}@example.com`;
    const { account } = await createPasswordAccount({
      name: "Founder Owner",
      email,
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
    const company = await createCompany("Founder Co", accountSub(account), email, "self", "office", "biweekly");
    const cookie = (
      await createSessionCookie(new Request("http://127.0.0.1/"), {
        sub: accountSub(account),
        email,
        name: account.name,
        emailVerified: true,
      })
    ).split(";")[0];

    assert.equal(await companyHasPaidAccess(company.id), false);
    const locked = await getEmployees(new Request("http://127.0.0.1/api/employees", { headers: { cookie } }));
    assert.equal(locked.status, 402);

    const checkout = await startCheckout(
      new Request("http://127.0.0.1/api/billing/checkout", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ planTier: "scale", promoCode: "adminkey12", uiMode: "hosted" }),
      }),
    );
    assert.equal(checkout.status, 200);
    const payload = (await checkout.json()) as { unlocked?: boolean; planTier?: string; promoCode?: string };
    assert.equal(payload.unlocked, true);
    assert.equal(payload.planTier, "scale");
    assert.equal(payload.promoCode, "ADMINKEY12");

    const row = (
      await sql<{
        plan_tier: string;
        subscription_status: string;
        billing_exempt: boolean | number;
        custom_monthly_price_cents: number | string | null;
      }>(
        "select plan_tier, subscription_status, billing_exempt, custom_monthly_price_cents from companies where id = $1",
        [company.id],
      )
    )[0];
    assert.equal(row.plan_tier, "scale");
    assert.equal(row.subscription_status, "active");
    assert.equal(Boolean(row.billing_exempt), true);
    assert.equal(Number(row.custom_monthly_price_cents), 0);
    assert.equal(await companyHasPaidAccess(company.id), true);

    const unlocked = await getEmployees(new Request("http://127.0.0.1/api/employees", { headers: { cookie } }));
    assert.equal(unlocked.status, 200);
  });
});
