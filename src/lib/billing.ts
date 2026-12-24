import Stripe from "stripe";
import { sql } from "./db";
import {
  LAUNCH_DISCOUNT_PERCENT,
  launchOfferActive,
  planByTier,
  PLANS,
  type PlanTier,
} from "./plans";
import { persistableInterval, type BillingInterval } from "./billing-interval";
import { listActivePromoCodes, promoCodesForStripeSync, type PromoCode } from "./promo";

export const LAUNCH_COUPON_ID = "blossom-launch-50";

export type CompanyBilling = {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  planTier: PlanTier | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  customMonthlyPriceCents: number | null;
  customPricingNote: string;
  billingExempt: boolean;
  billingInterval: BillingInterval;
};

export function centsToDollars(cents: number): number {
  return Math.round(cents) / 100;
}

export function dollarsToCents(amount: number): number {
  return Math.round(amount * 100);
}

export function effectiveMonthlyPriceCents(
  planTier: string | null | undefined,
  customMonthlyPriceCents: number | null | undefined,
): number | null {
  if (customMonthlyPriceCents != null && Number.isFinite(customMonthlyPriceCents) && customMonthlyPriceCents >= 0) {
    return Math.round(customMonthlyPriceCents);
  }
  const plan = planTier ? planByTier(planTier) : null;
  return plan ? dollarsToCents(plan.monthlyPrice) : null;
}

export function stripeSecretKey(): string {
  return process.env.STRIPE_SECRET_KEY?.trim() ?? "";
}

export function stripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
}

export function stripePublishableKey(): string {
  return (
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ||
    process.env.STRIPE_PUBLISHABLE_KEY?.trim() ||
    ""
  );
}

export function stripeCheckoutReady(): boolean {
  return stripeSecretKey() !== "";
}

export function paidSubscriptionStatus(status: string | null | undefined): boolean {
  const normalized = (status ?? "").trim().toLowerCase();
  return normalized === "active" || normalized === "trialing";
}

export async function companyHasPaidAccess(companyId: number): Promise<boolean> {
  const rows = await sql<{ billing_exempt: boolean | number; subscription_status: string | null }>(
    "select billing_exempt, subscription_status from companies where id = $1 and deleted_at is null",
    [companyId],
  );
  const row = rows[0];
  if (!row) return false;
  if (Boolean(row.billing_exempt)) return true;
  return paidSubscriptionStatus(row.subscription_status);
}

export const BILLING_UNAVAILABLE_MESSAGE = "Billing is temporarily unavailable. Please call 432-994-5563.";

export function billingRequiredMessage(): string {
  if (!stripeCheckoutReady()) {
    return BILLING_UNAVAILABLE_MESSAGE;
  }
  return "Payment is required before this company can open payroll. Choose a plan and complete checkout.";
}

export function stripeClient(): Stripe | null {
  const key = stripeSecretKey();
  if (!key) return null;
  return new Stripe(key);
}

export function publicPlans() {
  return PLANS.map((plan) => ({
    tier: plan.tier,
    name: plan.name,
    employeeLimit: plan.employeeLimit,
    monthlyPrice: plan.monthlyPrice,
    annualPrice: plan.annualPrice,
    launchPrice: plan.monthlyPrice,
    summary: plan.summary,
  }));
}

export async function readCompanyBilling(companyId: number): Promise<CompanyBilling> {
  const rows = await sql<{
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    plan_tier: string | null;
    subscription_status: string | null;
    current_period_end: Date | string | null;
    custom_monthly_price_cents: number | string | null;
    custom_pricing_note: string | null;
    billing_exempt: boolean | number | null;
    billing_interval: string | null;
  }>(
    `select stripe_customer_id, stripe_subscription_id, plan_tier, subscription_status, current_period_end,
            custom_monthly_price_cents, custom_pricing_note, billing_exempt, billing_interval
     from companies
     where id = $1`,
    [companyId],
  );
  const row = rows[0];
  const plan = row?.plan_tier ? planByTier(row.plan_tier) : null;
  const period = row?.current_period_end ? new Date(row.current_period_end) : null;
  const customCents =
    row?.custom_monthly_price_cents == null || row.custom_monthly_price_cents === ""
      ? null
      : Number(row.custom_monthly_price_cents);
  return {
    stripeCustomerId: row?.stripe_customer_id ?? null,
    stripeSubscriptionId: row?.stripe_subscription_id ?? null,
    planTier: plan?.tier ?? null,
    subscriptionStatus: row?.subscription_status ?? null,
    currentPeriodEnd: period && !Number.isNaN(period.getTime()) ? period.toISOString() : null,
    customMonthlyPriceCents: customCents != null && Number.isFinite(customCents) ? customCents : null,
    customPricingNote: (row?.custom_pricing_note ?? "").trim(),
    billingExempt: Boolean(row?.billing_exempt),
    billingInterval: persistableInterval(row?.billing_interval),
  };
}

export async function employeeCount(companyId: number): Promise<number> {
  const rows = await sql<{ count: string | number }>(
    "select count(*)::int as count from employees where company_id = $1 and status not in ('inactive', 'terminated')",
    [companyId],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function saveStripeCustomer(companyId: number, customerId: string): Promise<void> {
  await sql("update companies set stripe_customer_id = $2 where id = $1", [companyId, customerId]);
}

export async function saveSubscription(input: {
  companyId?: number | null;
  customerId: string | null;
  subscriptionId: string | null;
  planTier: string | null;
  status: string | null;
  periodEnd: Date | null;
  billingInterval?: string | null;
}): Promise<void> {
  const plan = input.planTier ? planByTier(input.planTier)?.tier ?? null : null;
  const interval = input.billingInterval ? persistableInterval(input.billingInterval) : null;
  if (input.companyId) {
    await sql(
      `update companies
       set stripe_customer_id = coalesce($2, stripe_customer_id),
           stripe_subscription_id = $3,
           plan_tier = coalesce($4, plan_tier),
           subscription_status = $5,
           current_period_end = $6,
           billing_interval = coalesce($7, billing_interval)
       where id = $1`,
      [input.companyId, input.customerId, input.subscriptionId, plan, input.status, input.periodEnd, interval],
    );
    return;
  }
  if (input.subscriptionId) {
    const updated = await sql<{ id: number }>(
      `update companies
       set stripe_customer_id = coalesce($2, stripe_customer_id),
           plan_tier = coalesce($3, plan_tier),
           subscription_status = $4,
           current_period_end = $5,
           billing_interval = coalesce($6, billing_interval)
       where stripe_subscription_id = $1
       returning id`,
      [input.subscriptionId, input.customerId, plan, input.status, input.periodEnd, interval],
    );
    if (updated[0]) return;
  }
  if (input.customerId) {
    await sql(
      `update companies
       set stripe_subscription_id = coalesce($2, stripe_subscription_id),
           plan_tier = coalesce($3, plan_tier),
           subscription_status = $4,
           current_period_end = $5,
           billing_interval = coalesce($6, billing_interval)
       where stripe_customer_id = $1`,
      [input.customerId, input.subscriptionId, plan, input.status, input.periodEnd, interval],
    );
  }
}

/**
 * Records when a company first became past due or canceled, so recovery emails count
 * days from the real event instead of the subscription period end.
 * - past_due / unpaid: set past_due_at once (kept through repeated retries)
 * - canceled: set canceled_at once
 * - active / trialing: clear both, so a later failure starts a fresh reminder sequence
 */
export async function recordBillingDates(input: {
  companyId?: number | null;
  customerId?: string | null;
  subscriptionId?: string | null;
  status: string | null;
  at?: Date;
}): Promise<void> {
  const status = (input.status ?? "").trim().toLowerCase();
  const at = (input.at ?? new Date()).toISOString();
  let setClause = "";
  if (status === "past_due" || status === "unpaid") {
    setClause = "past_due_at = coalesce(past_due_at, $2), canceled_at = null";
  } else if (status === "canceled") {
    setClause = "canceled_at = coalesce(canceled_at, $2)";
  } else if (status === "active" || status === "trialing") {
    setClause = "past_due_at = null, canceled_at = null";
  } else {
    return;
  }
  const clears = status === "active" || status === "trialing";
  const withValue = (id: number | string) => (clears ? [id] : [id, at]);
  if (input.companyId) {
    await sql(`update companies set ${setClause} where id = $1`, withValue(input.companyId));
    return;
  }
  if (input.subscriptionId) {
    const updated = await sql<{ id: number }>(
      `update companies set ${setClause} where stripe_subscription_id = $1 returning id`,
      withValue(input.subscriptionId),
    );
    if (updated[0]) return;
  }
  if (input.customerId) {
    await sql(`update companies set ${setClause} where stripe_customer_id = $1`, withValue(input.customerId));
  }
}

export function stripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export function subscriptionPeriodEnd(subscription: Stripe.Subscription): Date | null {
  const itemEnd = subscription.items.data[0]?.current_period_end;
  const legacy = (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end;
  const unix = itemEnd ?? legacy;
  return typeof unix === "number" ? new Date(unix * 1000) : null;
}

export function stripeCouponDuration(duration: string | null | undefined): "once" | "forever" {
  return duration === "forever" ? "forever" : "once";
}

export async function unlockCompanyComplimentary(input: {
  companyId: number;
  planTier: string;
  note: string;
}): Promise<void> {
  await sql(
    `update companies
     set plan_tier = $2,
         subscription_status = 'active',
         billing_exempt = true,
         custom_monthly_price_cents = 0,
         custom_pricing_note = $3
     where id = $1`,
    [input.companyId, input.planTier, input.note],
  );
}

export function stripePromoCouponId(code: string): string {
  return `blossom-promo-${code.toLowerCase()}`;
}

function stripeErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "";
}

function stripeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function stripeResourceAlreadyExists(error: unknown): boolean {
  const code = stripeErrorCode(error);
  if (code === "resource_already_exists") return true;
  return /already exists/i.test(stripeErrorMessage(error));
}

export async function ensurePromoCoupon(
  stripe: Stripe,
  code: string,
  percentOff: number,
  duration: string = "once",
): Promise<string> {
  const couponId = stripePromoCouponId(code);
  try {
    const existing = await stripe.coupons.retrieve(couponId);
    if (existing.valid) return existing.id;
  } catch {
    // Create the coupon the first time this promo code is used at checkout.
  }
  try {
    const created = await stripe.coupons.create({
      id: couponId,
      percent_off: percentOff,
      duration: stripeCouponDuration(duration),
      name: `Blossom Payroll promo ${code}`,
    });
    return created.id;
  } catch (error) {
    if (!stripeResourceAlreadyExists(error)) throw error;
    const existing = await stripe.coupons.retrieve(couponId);
    return existing.id;
  }
}

const PROMO_SYNC_TTL_MS = 5 * 60 * 1000;
let promoSyncCompletedAt = 0;
let promoSyncInFlight: Promise<void> | null = null;

export function resetStripePromotionCodeCache(): void {
  promoSyncCompletedAt = 0;
  promoSyncInFlight = null;
}

function couponIdFromPromotion(promotion: Stripe.PromotionCode | { promotion?: { coupon?: string | { id: string } | null } }): string | null {
  const coupon = promotion.promotion?.coupon;
  if (!coupon) return null;
  return typeof coupon === "string" ? coupon : coupon.id;
}

async function ensureStripePromotionCode(stripe: Stripe, promo: PromoCode, couponId: string): Promise<void> {
  const code = promo.code.toUpperCase();
  const listed = await stripe.promotionCodes.list({ code, limit: 10 });
  const existing = listed.data.find((item) => item.code.toUpperCase() === code);
  if (existing) {
    const existingCoupon = couponIdFromPromotion(existing);
    if (existing.active && (!existingCoupon || existingCoupon === couponId)) return;
    if (!existing.active) {
      try {
        await stripe.promotionCodes.update(existing.id, { active: true });
        return;
      } catch (error) {
        if (!stripeResourceAlreadyExists(error)) throw error;
        return;
      }
    }
    return;
  }
  try {
    await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: couponId },
      code,
      active: true,
    });
  } catch (error) {
    if (!stripeResourceAlreadyExists(error)) throw error;
  }
}

async function syncStripePromotionCodes(stripe: Stripe): Promise<void> {
  const codes = promoCodesForStripeSync(await listActivePromoCodes());
  for (const promo of codes) {
    try {
      const couponId = await ensurePromoCoupon(stripe, promo.code, promo.percentOff, promo.duration);
      await ensureStripePromotionCode(stripe, promo, couponId);
    } catch (error) {
      if (stripeResourceAlreadyExists(error)) continue;
      console.error("Stripe promotion code sync failed", promo.code, stripeErrorMessage(error));
    }
  }
}

export async function ensureStripePromotionCodes(stripe: Stripe): Promise<void> {
  if (promoSyncCompletedAt > 0 && Date.now() - promoSyncCompletedAt < PROMO_SYNC_TTL_MS) return;
  if (promoSyncInFlight) {
    await promoSyncInFlight;
    return;
  }
  promoSyncInFlight = syncStripePromotionCodes(stripe)
    .then(() => {
      promoSyncCompletedAt = Date.now();
    })
    .catch((error: unknown) => {
      console.error("Stripe promotion code sync failed", stripeErrorMessage(error));
    })
    .finally(() => {
      promoSyncInFlight = null;
    });
  await promoSyncInFlight;
}

export async function complimentaryUnlockFromPromo(input: {
  companyId: number;
  planTier: string;
  promo: PromoCode;
}): Promise<void> {
  await unlockCompanyComplimentary({
    companyId: input.companyId,
    planTier: input.planTier,
    note: input.promo.note || "Founder complimentary full-access promo code",
  });
  const { unlockPosAddon } = await import("./pos-billing");
  await unlockPosAddon(input.companyId, input.promo.note || "Complimentary POS access");
  const { sendWelcomeEmailOnce } = await import("./welcome-email");
  await sendWelcomeEmailOnce(input.companyId);
}

export async function ensureLaunchCoupon(stripe: Stripe): Promise<string | null> {
  if (!launchOfferActive()) return null;
  return ensurePromoCoupon(stripe, "LAUNCH50", LAUNCH_DISCOUNT_PERCENT);
}

export async function companyIdForCustomer(customerId: string): Promise<number | null> {
  const rows = await sql<{ id: number }>("select id from companies where stripe_customer_id = $1", [customerId]);
  return rows[0]?.id ?? null;
}
