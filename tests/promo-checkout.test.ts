import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type Stripe from "stripe";
import { POST as applyPromo } from "../src/app/api/billing/apply-promo/route";
import { GET as getEmployees } from "../src/app/api/employees/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import {
  companyHasPaidAccess,
  ensureStripePromotionCodes,
  resetStripePromotionCodeCache,
  stripePromoCouponId,
} from "../src/lib/billing";
import {
  checkoutSessionCreateParams,
  checkoutSessionPaymentComplete,
  fulfillPaidCheckoutSession,
  type CheckoutSessionInput,
} from "../src/lib/checkout";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { planByTier } from "../src/lib/plans";
import { companyHasPosAccess, posAddonCheckoutParams, readPosCompany } from "../src/lib/pos-billing";
import { createSessionCookie } from "../src/lib/session";

type FakeCoupon = { id: string; valid: boolean };
type FakePromotion = {
  id: string;
  code: string;
  active: boolean;
  promotion: { type: "coupon"; coupon: string };
};

function alreadyExists(message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = "resource_already_exists";
  return error;
}

function missing(message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = "resource_missing";
  return error;
}

function fakeStripe(options?: { couponCreateExists?: boolean; promotionCreateExists?: boolean }) {
  const coupons = new Map<string, FakeCoupon>();
  const promotions: FakePromotion[] = [];
  const calls = { couponRetrieve: 0, couponCreate: 0, promotionList: 0, promotionCreate: 0 };
  const stripe = {
    coupons: {
      retrieve: async (id: string) => {
        calls.couponRetrieve += 1;
        const found = coupons.get(id);
        if (!found) throw missing(`No such coupon: ${id}`);
        return found;
      },
      create: async (params: { id: string }) => {
        calls.couponCreate += 1;
        if (options?.couponCreateExists || coupons.has(params.id)) {
          coupons.set(params.id, { id: params.id, valid: true });
          throw alreadyExists("Coupon already exists.");
        }
        const created = { id: params.id, valid: true };
        coupons.set(params.id, created);
        return created;
      },
    },
    promotionCodes: {
      list: async (params: { code: string }) => {
        calls.promotionList += 1;
        return { data: promotions.filter((item) => item.code.toUpperCase() === params.code.toUpperCase()) };
      },
      create: async (params: { code: string; promotion: { coupon: string } }) => {
        calls.promotionCreate += 1;
        if (options?.promotionCreateExists || promotions.some((item) => item.code === params.code && item.active)) {
          promotions.push({
            id: `promo_${params.code}`,
            code: params.code,
            active: true,
            promotion: { type: "coupon", coupon: params.promotion.coupon },
          });
          throw alreadyExists("Promotion code already exists.");
        }
        const created = {
          id: `promo_${params.code}`,
          code: params.code,
          active: true,
          promotion: { type: "coupon" as const, coupon: params.promotion.coupon },
        };
        promotions.push(created);
        return created;
      },
      update: async (id: string, params: { active: boolean }) => {
        const found = promotions.find((item) => item.id === id);
        if (found) found.active = params.active;
        return found;
      },
    },
  };
  return { stripe: stripe as unknown as Stripe, coupons, promotions, calls };
}

async function ownerSession(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Promo Owner",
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
  return { company, cookie, email };
}

describe("Stripe promotion code sync", () => {
  it("creates blossom-promo coupons and ADMINKEY12 promotion codes", async () => {
    resetStripePromotionCodeCache();
    const fake = fakeStripe();
    await ensureStripePromotionCodes(fake.stripe);
    assert.equal(fake.coupons.has("blossom-promo-adminkey12"), true);
    assert.equal(fake.coupons.has(stripePromoCouponId("LAUNCH50")), true);
    assert.equal(
      fake.promotions.some((item) => item.code === "ADMINKEY12" && item.active && item.promotion.coupon === "blossom-promo-adminkey12"),
      true,
    );
    const created = fake.calls.promotionCreate;
    await ensureStripePromotionCodes(fake.stripe);
    assert.equal(fake.calls.promotionCreate, created);
  });

  it("treats Stripe already-exists errors as success and does not throw", async () => {
    resetStripePromotionCodeCache();
    const fake = fakeStripe({ couponCreateExists: true, promotionCreateExists: true });
    await ensureStripePromotionCodes(fake.stripe);
    assert.equal(fake.coupons.has("blossom-promo-adminkey12"), true);
    assert.equal(fake.promotions.some((item) => item.code === "ADMINKEY12"), true);
  });
});

describe("Checkout promotion flags", () => {
  it("sets allow_promotion_codes on payroll Checkout when no coupon is pre-applied", () => {
    const plan = planByTier("growth");
    assert.ok(plan);
    const input: CheckoutSessionInput = {
      origin: "https://blossompayroll.com",
      customerId: "cus_test",
      companyId: 9,
      plan,
      unitAmount: 9900,
      customPrice: false,
      customPricingNote: "",
      coupon: null,
      uiMode: "hosted",
    };
    const params = checkoutSessionCreateParams(input);
    assert.equal(params.allow_promotion_codes, true);
    assert.equal(params.discounts, undefined);
  });

  it("sets allow_promotion_codes on POS add-on Checkout when no coupon is pre-applied", () => {
    const params = posAddonCheckoutParams({
      origin: "https://blossompayroll.com",
      customerId: "cus_pos",
      companyId: 3,
      uiMode: "embedded",
    });
    assert.equal(params.allow_promotion_codes, true);
  });

  it("treats paid and no_payment_required checkout sessions as complete", () => {
    assert.equal(checkoutSessionPaymentComplete({ status: "complete", payment_status: "paid" }), true);
    assert.equal(checkoutSessionPaymentComplete({ status: "complete", payment_status: "no_payment_required" }), true);
    assert.equal(checkoutSessionPaymentComplete({ status: "complete", payment_status: "unpaid" }), false);
    assert.equal(checkoutSessionPaymentComplete({ status: "open", payment_status: "no_payment_required" }), false);
  });
});

describe("$0 no_payment_required fulfillment", () => {
  it("unlocks payroll and POS after a complimentary Stripe Checkout session", async () => {
    const { company } = await ownerSession("zero-checkout");
    assert.equal(await companyHasPaidAccess(company.id), false);
    const stripe = {
      checkout: {
        sessions: {
          retrieve: async () => ({
            id: "cs_zero",
            status: "complete",
            payment_status: "no_payment_required",
            metadata: { companyId: String(company.id), planTier: "scale" },
            client_reference_id: String(company.id),
            customer: "cus_zero",
            subscription: "sub_zero",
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
          id: "sub_zero",
          status: "active",
          customer: "cus_zero",
          metadata: { planTier: "scale", companyId: String(company.id) },
          items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400 }] },
        }),
      },
      promotionCodes: {
        retrieve: async () => ({ code: "ADMINKEY12" }),
      },
    } as unknown as Stripe;

    const result = await fulfillPaidCheckoutSession({
      stripe,
      sessionId: "cs_zero",
      companyId: company.id,
    });
    assert.equal(result.paid, true);
    assert.equal(result.paymentStatus, "no_payment_required");
    assert.equal(await companyHasPaidAccess(company.id), true);
    const pos = await readPosCompany(company.id);
    assert.equal(companyHasPosAccess(pos), true);
    const row = (
      await sql<{ billing_exempt: boolean | number; custom_monthly_price_cents: number | string | null }>(
        "select billing_exempt, custom_monthly_price_cents from companies where id = $1",
        [company.id],
      )
    )[0];
    assert.equal(Boolean(row.billing_exempt), true);
    assert.equal(Number(row.custom_monthly_price_cents), 0);
  });
});

describe("/api/billing/apply-promo", () => {
  it("rejects an invalid promo code with a clear error", async () => {
    const { cookie } = await ownerSession("promo-invalid");
    const response = await applyPromo(
      new Request("http://127.0.0.1/api/billing/apply-promo", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ promoCode: "NOTAREALCODE" }),
      }),
    );
    assert.equal(response.status, 400);
    const payload = (await response.json()) as { error?: string };
    assert.equal(payload.error, "That promo code is not valid.");
  });

  it("applies LAUNCH50 as a partial discount for checkout", async () => {
    const { cookie } = await ownerSession("promo-launch");
    const response = await applyPromo(
      new Request("http://127.0.0.1/api/billing/apply-promo", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ promoCode: "launch50" }),
      }),
    );
    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      applied?: boolean;
      unlocked?: boolean;
      promoCode?: string;
      percentOff?: number;
      message?: string;
    };
    assert.equal(payload.applied, true);
    assert.equal(payload.unlocked, false);
    assert.equal(payload.promoCode, "LAUNCH50");
    assert.equal(payload.percentOff, 50);
    assert.equal(payload.message, "Code LAUNCH50 applied — 50% off will be included at checkout");
  });

  it("unlocks payroll and POS immediately with ADMINKEY12", async () => {
    const { company, cookie } = await ownerSession("promo-admin");
    assert.equal(await companyHasPaidAccess(company.id), false);
    const locked = await getEmployees(new Request("http://127.0.0.1/api/employees", { headers: { cookie } }));
    assert.equal(locked.status, 402);

    const response = await applyPromo(
      new Request("http://127.0.0.1/api/billing/apply-promo", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ promoCode: "adminkey12" }),
      }),
    );
    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      unlocked?: boolean;
      posUnlocked?: boolean;
      promoCode?: string;
    };
    assert.equal(payload.unlocked, true);
    assert.equal(payload.posUnlocked, true);
    assert.equal(payload.promoCode, "ADMINKEY12");
    assert.equal(await companyHasPaidAccess(company.id), true);
    const pos = await readPosCompany(company.id);
    assert.equal(companyHasPosAccess(pos), true);
    const unlocked = await getEmployees(new Request("http://127.0.0.1/api/employees", { headers: { cookie } }));
    assert.equal(unlocked.status, 200);
  });
});
