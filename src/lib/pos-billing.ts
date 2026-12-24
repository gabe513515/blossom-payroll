import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { persistableInterval, posAddonAmountCents, stripeRecurring, type BillingInterval } from "./billing-interval";
import { SAAS_BUSINESS_TAX_CODE, type CheckoutUiMode } from "./checkout";
import { sql } from "./db";
import { HttpError } from "./validate";

export const POS_ADDON_PRICE_CENTS = 10000;
export const POS_ADDON_ANNUAL_PRICE_CENTS = 100000;
export const POS_ADDON_NAME = "Blossom POS + P&L + Daily Restock";

export type PosCompanyBilling = {
  posAddonActive: boolean;
  posStripeSubscriptionId: string | null;
  posStripeAccountId: string | null;
  posStripeChargesEnabled: boolean;
  posStripePayoutsEnabled: boolean;
  posTaxRateBps: number;
  posTermsAcceptedAt: string | null;
  billingExempt: boolean;
  posBillingInterval: BillingInterval;
};

function asBool(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

export async function readPosCompany(companyId: number): Promise<PosCompanyBilling> {
  const rows = await sql<{
    pos_addon_active: boolean | number | null;
    pos_stripe_subscription_id: string | null;
    pos_stripe_account_id: string | null;
    pos_stripe_charges_enabled: boolean | number | null;
    pos_stripe_payouts_enabled: boolean | number | null;
    pos_tax_rate_bps: number | string | null;
    pos_terms_accepted_at: string | null;
    billing_exempt: boolean | number | null;
    pos_billing_interval: string | null;
  }>(
    `select pos_addon_active, pos_stripe_subscription_id, pos_stripe_account_id,
            pos_stripe_charges_enabled, pos_stripe_payouts_enabled, pos_tax_rate_bps,
            pos_terms_accepted_at::text as pos_terms_accepted_at, billing_exempt, pos_billing_interval
     from companies where id = $1`,
    [companyId],
  );
  const row = rows[0];
  return {
    posAddonActive: asBool(row?.pos_addon_active),
    posStripeSubscriptionId: row?.pos_stripe_subscription_id ?? null,
    posStripeAccountId: row?.pos_stripe_account_id ?? null,
    posStripeChargesEnabled: asBool(row?.pos_stripe_charges_enabled),
    posStripePayoutsEnabled: asBool(row?.pos_stripe_payouts_enabled),
    posTaxRateBps: Number(row?.pos_tax_rate_bps ?? 825) || 825,
    posTermsAcceptedAt: row?.pos_terms_accepted_at ?? null,
    billingExempt: asBool(row?.billing_exempt),
    posBillingInterval: persistableInterval(row?.pos_billing_interval),
  };
}

export function companyHasPosAccess(company: Pick<PosCompanyBilling, "posAddonActive" | "billingExempt">): boolean {
  return company.billingExempt || company.posAddonActive;
}

export async function unlockPosAddon(companyId: number, note?: string): Promise<void> {
  await sql(
    `update companies
     set pos_addon_active = true
     where id = $1`,
    [companyId],
  );
  void note;
}

export async function savePosSubscription(input: {
  companyId?: number | null;
  subscriptionId: string | null;
  status: string | null;
  billingInterval?: string | null;
}): Promise<void> {
  const active = (input.status ?? "").toLowerCase() === "active" || (input.status ?? "").toLowerCase() === "trialing";
  const interval = input.billingInterval ? persistableInterval(input.billingInterval) : null;
  if (input.companyId) {
    await sql(
      `update companies
       set pos_stripe_subscription_id = coalesce($2, pos_stripe_subscription_id),
           pos_addon_active = $3,
           pos_billing_interval = coalesce($4, pos_billing_interval)
       where id = $1`,
      [input.companyId, input.subscriptionId, active, interval],
    );
    return;
  }
  if (!input.subscriptionId) return;
  await sql(
    `update companies
     set pos_addon_active = $2,
         pos_billing_interval = coalesce($3, pos_billing_interval)
     where pos_stripe_subscription_id = $1`,
    [input.subscriptionId, active, interval],
  );
}

export async function companyIdForPosSubscription(subscriptionId: string): Promise<number | null> {
  const rows = await sql<{ id: number }>("select id from companies where pos_stripe_subscription_id = $1", [subscriptionId]);
  return rows[0]?.id ?? null;
}

export async function acceptPosTerms(companyId: number): Promise<void> {
  await sql("update companies set pos_terms_accepted_at = now() where id = $1", [companyId]);
}

export async function savePosTaxRate(companyId: number, taxRateBps: number): Promise<void> {
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 2000) {
    throw new HttpError(400, "Sales tax must be between 0% and 20%.");
  }
  await sql("update companies set pos_tax_rate_bps = $2 where id = $1", [companyId, taxRateBps]);
}

function checkoutIntegrationIdentifier(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const bytes = randomBytes(8);
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `blossom-pos-addon-${suffix}`;
}

export function posAddonCheckoutParams(input: {
  origin: string;
  customerId: string;
  companyId: number;
  uiMode: CheckoutUiMode;
  coupon?: string | null;
  interval?: BillingInterval;
  /** Hide Stripe's own promotion code box (used for annual Checkout while a monthly-only code is active). */
  blockPromotionCodeEntry?: boolean;
}): Stripe.Checkout.SessionCreateParams {
  const embedded = input.uiMode === "embedded";
  const interval = persistableInterval(input.interval);
  const unitAmount = posAddonAmountCents(interval);
  const priceLabel =
    interval === "year" ? "$1,000/yr" : interval === "semimonthly" ? `$${(unitAmount / 100).toFixed(2)}/2 wks` : "$100/mo";
  const successPath = `${input.origin}/pos?addon=success&session_id={CHECKOUT_SESSION_ID}`;
  return {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: String(input.companyId),
    managed_payments: { enabled: false },
    integration_identifier: checkoutIntegrationIdentifier(),
    ...(embedded
      ? { ui_mode: "embedded_page" as const, return_url: successPath }
      : {
          ui_mode: "hosted_page" as const,
          success_url: successPath,
          cancel_url: `${input.origin}/pos?addon=cancel`,
        }),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: unitAmount,
          recurring: stripeRecurring(interval),
          product_data: {
            name: `${POS_ADDON_NAME} · ${priceLabel}`,
            description: "Point of sale, profit and loss, daily inventory restock, and Food Waste Bin Charts for this company.",
            tax_code: SAAS_BUSINESS_TAX_CODE,
          },
        },
      },
    ],
    metadata: {
      companyId: String(input.companyId),
      addon: "pos",
      interval,
      pos_interval: interval,
    },
    subscription_data: {
      metadata: {
        companyId: String(input.companyId),
        addon: "pos",
        interval,
        pos_interval: interval,
      },
    },
    ...(input.coupon
      ? { discounts: [{ coupon: input.coupon }] }
      : // Annual Checkout hides Stripe's promotion code box while a monthly-only code (FIRSTMONTH)
        // is active, so it cannot be typed there to make a full year free. Codes entered on the
        // Billing page are still checked and attached by our server.
        { allow_promotion_codes: !(interval !== "month" && input.blockPromotionCodeEntry) }),
  };
}
