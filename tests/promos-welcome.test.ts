import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST as applyPromo } from "../src/app/api/billing/apply-promo/route";
import { POST as startCheckout } from "../src/app/api/billing/checkout/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { companyHasPaidAccess } from "../src/lib/billing";
import { checkoutSessionCreateParams, type CheckoutSessionInput } from "../src/lib/checkout";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { planByTier } from "../src/lib/plans";
import {
  FIRST_MONTH_ANNUAL_MESSAGE,
  isComplimentaryPromo,
  lookupPromoCode,
  promoBlockedForInterval,
} from "../src/lib/promo";
import { createSessionCookie } from "../src/lib/session";
import { buildWelcomeEmail, sendWelcomeEmailOnce, welcomeEmailSubject } from "../src/lib/welcome-email";
import type { MailResult } from "../src/lib/mail";

async function ownerSession(label: string) {
  const email = label + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "@example.com";
  const { account } = await createPasswordAccount({
    name: "Promo Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(label + " Co", accountSub(account), email, "self", "office", "biweekly");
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

function post(url: string, cookie: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("promo code migrations", () => {
  it("keeps ADMINKEY12 active as a 100% forever code", async () => {
    const rows = await sql<{ percent_off: number; duration: string; active: boolean | number }>(
      "select percent_off, duration, active from promo_codes where code = 'ADMINKEY12'",
    );
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].percent_off), 100);
    assert.equal(rows[0].duration, "forever");
    const promo = await lookupPromoCode("adminkey12");
    assert.ok(promo);
    assert.equal(isComplimentaryPromo(promo), true);
  });

  it("keeps FIRSTMONTH active as a 100% once code that is not a complimentary unlock", async () => {
    const rows = await sql<{ percent_off: number; duration: string }>(
      "select percent_off, duration from promo_codes where code = 'FIRSTMONTH'",
    );
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].percent_off), 100);
    assert.equal(rows[0].duration, "once");
    const promo = await lookupPromoCode("firstmonth");
    assert.ok(promo);
    assert.equal(promo.code, "FIRSTMONTH");
    assert.equal(isComplimentaryPromo(promo), false);
    assert.equal(promoBlockedForInterval(promo, "month"), false);
    assert.equal(promoBlockedForInterval(promo, "year"), true);
  });

  it("reactivates both codes if they were switched off", async () => {
    const { readFile } = await import("node:fs/promises");
    await sql("update promo_codes set active = false where code in ('ADMINKEY12', 'FIRSTMONTH')");
    assert.equal(await lookupPromoCode("ADMINKEY12").catch(() => null), null);
    const migration = await readFile("migrations/041_welcome_email_and_active_promos.sql", "utf8");
    for (const statement of migration.split(";").map((s) => s.replace(/^\s*--.*$/gm, "").trim()).filter(Boolean)) {
      if (/^alter\s+table/i.test(statement)) continue; // DDL re-run is covered by the migration runner itself.
      await sql(statement);
    }
    assert.ok(await lookupPromoCode("ADMINKEY12"));
    assert.ok(await lookupPromoCode("FIRSTMONTH"));
  });
});

describe("FIRSTMONTH monthly-only rule", () => {
  it("applies FIRSTMONTH on monthly billing without unlocking for free forever", async () => {
    const { company, cookie } = await ownerSession("firstmonth-monthly");
    const response = await applyPromo(
      post("http://127.0.0.1/api/billing/apply-promo", cookie, { promoCode: "firstmonth", interval: "month" }),
    );
    assert.equal(response.status, 200);
    const payload = (await response.json()) as { applied?: boolean; unlocked?: boolean; promoCode?: string };
    assert.equal(payload.applied, true);
    assert.equal(payload.unlocked, false);
    assert.equal(payload.promoCode, "FIRSTMONTH");
    assert.equal(await companyHasPaidAccess(company.id), false);
  });

  it("rejects FIRSTMONTH on annual billing at apply-promo", async () => {
    const { cookie } = await ownerSession("firstmonth-annual");
    const response = await applyPromo(
      post("http://127.0.0.1/api/billing/apply-promo", cookie, { promoCode: "FIRSTMONTH", interval: "year" }),
    );
    assert.equal(response.status, 400);
    const payload = (await response.json()) as { error?: string };
    assert.equal(payload.error, FIRST_MONTH_ANNUAL_MESSAGE);
    assert.equal(FIRST_MONTH_ANNUAL_MESSAGE, "This promo code applies to monthly plans only. Switch to monthly billing to use it.");
  });

  for (const tier of ["starter", "growth", "scale"] as const) {
    it("rejects FIRSTMONTH on annual " + tier + " checkout and accepts it on monthly", async () => {
      const { cookie } = await ownerSession("firstmonth-checkout-" + tier);
      const annual = await startCheckout(
        post("http://127.0.0.1/api/billing/checkout", cookie, { planTier: tier, promoCode: "FIRSTMONTH", interval: "year" }),
      );
      assert.equal(annual.status, 400);
      const payload = (await annual.json()) as { error?: string };
      assert.equal(payload.error, FIRST_MONTH_ANNUAL_MESSAGE);

      const monthly = await startCheckout(
        post("http://127.0.0.1/api/billing/checkout", cookie, { planTier: tier, promoCode: "FIRSTMONTH", interval: "month" }),
      );
      const monthlyPayload = (await monthly.json()) as { error?: string; unlocked?: boolean };
      assert.notEqual(monthlyPayload.error, FIRST_MONTH_ANNUAL_MESSAGE);
      assert.notEqual(monthlyPayload.unlocked, true);
    });
  }

  it("still unlocks with ADMINKEY12 on annual billing", async () => {
    const { company, cookie } = await ownerSession("admin-annual");
    const response = await applyPromo(
      post("http://127.0.0.1/api/billing/apply-promo", cookie, { promoCode: "ADMINKEY12", interval: "year" }),
    );
    assert.equal(response.status, 200);
    const payload = (await response.json()) as { unlocked?: boolean };
    assert.equal(payload.unlocked, true);
    assert.equal(await companyHasPaidAccess(company.id), true);
  });

  it("hides Stripe's promotion code box on annual Checkout only when asked", () => {
    const plan = planByTier("growth")!;
    const base: CheckoutSessionInput = {
      origin: "https://blossompayroll.com",
      customerId: "cus_test",
      companyId: 1,
      plan,
      unitAmount: 99000,
      customPrice: false,
      customPricingNote: "",
      coupon: null,
      uiMode: "hosted",
    };
    assert.equal(checkoutSessionCreateParams({ ...base, interval: "year", blockPromotionCodeEntry: true }).allow_promotion_codes, false);
    assert.equal(checkoutSessionCreateParams({ ...base, interval: "month", blockPromotionCodeEntry: true }).allow_promotion_codes, true);
    assert.equal(checkoutSessionCreateParams({ ...base, interval: "year" }).allow_promotion_codes, true);
  });
});

describe("welcome email", () => {
  it("builds plan-specific copy with the upgrade note and no private promo code", () => {
    for (const tier of ["starter", "growth", "scale"] as const) {
      const plan = planByTier(tier)!;
      const email = buildWelcomeEmail({ companyName: "Rose Cafe", plan, interval: "month", includesPos: false });
      assert.equal(email.subject, welcomeEmailSubject(plan.name));
      assert.equal(email.subject, "Welcome to Blossom Payroll - your " + plan.name + " plan is ready");
      assert.match(email.text, /upgrade your plan at absolutely any time/);
      assert.match(email.text, /Gabriel Espinoza/);
      assert.match(email.text, /432-994-5563/);
      assert.doesNotMatch(email.text + email.html + email.subject, /FIRSTMONTH/i);
      assert.doesNotMatch(email.text + email.subject, /\u2014/);
      assert.doesNotMatch(email.text, /Integrated POS add-on/);
    }
    const starter = buildWelcomeEmail({ companyName: "A", plan: planByTier("starter")!, interval: "month", includesPos: false });
    assert.match(starter.text, /up to 15 employees/);
    const growth = buildWelcomeEmail({ companyName: "A", plan: planByTier("growth")!, interval: "year", includesPos: false });
    assert.match(growth.text, /up to 50 employees/);
    assert.match(growth.text, /\$990 a year/);
    const scale = buildWelcomeEmail({ companyName: "A", plan: planByTier("scale")!, interval: "month", includesPos: true });
    assert.match(scale.text, /unlimited employees/);
    assert.match(scale.text, /Integrated POS add-on included alongside your payroll account/);
  });

  it("sends once after a complimentary unlock and never double-sends", async () => {
    const { company, cookie, email } = await ownerSession("welcome-admin");
    const outbox: { to: string; subject: string; text: string }[] = [];
    const send = async (message: { to: string; subject: string; text: string }): Promise<MailResult> => {
      outbox.push(message);
      return { status: "sent", provider: "resend", detail: "ok" };
    };

    const before = await sendWelcomeEmailOnce(company.id, { send });
    assert.equal(before.status, "not_active");

    const response = await applyPromo(
      post("http://127.0.0.1/api/billing/apply-promo", cookie, { promoCode: "ADMINKEY12" }),
    );
    assert.equal(response.status, 200);

    // The unlock path already attempted the welcome email (preview mode in tests, no provider configured).
    const rows = await sql<{ welcome_email_sent_at: string | null }>(
      "select welcome_email_sent_at from companies where id = $1",
      [company.id],
    );
    assert.ok(rows[0].welcome_email_sent_at, "welcome email should be claimed after unlock");

    const retry = await sendWelcomeEmailOnce(company.id, { send });
    assert.equal(retry.status, "already_sent");
    assert.equal(outbox.length, 0);
    void email;
  });

  it("sends to the company admin once a paid subscription is active, and retries are idempotent", async () => {
    const { company, email } = await ownerSession("welcome-paid");
    await sql(
      "update companies set subscription_status = 'active', plan_tier = 'growth', billing_interval = 'month' where id = $1",
      [company.id],
    );
    const outbox: { to: string; subject: string; text: string }[] = [];
    const send = async (message: { to: string; subject: string; text: string }): Promise<MailResult> => {
      outbox.push(message);
      return { status: "sent", provider: "resend", detail: "ok" };
    };
    const [first, second] = await Promise.all([
      sendWelcomeEmailOnce(company.id, { send }),
      sendWelcomeEmailOnce(company.id, { send }),
    ]);
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, ["already_sent", "sent"]);
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].to, email.toLowerCase());
    assert.equal(outbox[0].subject, "Welcome to Blossom Payroll - your Growth plan is ready");
    assert.match(outbox[0].text, /up to 50 employees/);

    const third = await sendWelcomeEmailOnce(company.id, { send });
    assert.equal(third.status, "already_sent");
    assert.equal(outbox.length, 1);
  });

  it("releases the claim when delivery fails so a later retry can send", async () => {
    const { company } = await ownerSession("welcome-fail");
    await sql("update companies set subscription_status = 'active', plan_tier = 'starter' where id = $1", [company.id]);
    const failed = await sendWelcomeEmailOnce(company.id, {
      send: async () => ({ status: "failed", provider: "resend", detail: "boom" }),
    });
    assert.equal(failed.status, "failed");
    const sent: string[] = [];
    const retry = await sendWelcomeEmailOnce(company.id, {
      send: async (message) => {
        sent.push(message.to);
        return { status: "sent", provider: "resend", detail: "ok" };
      },
    });
    assert.equal(retry.status, "sent");
    assert.equal(sent.length, 1);
  });
});
