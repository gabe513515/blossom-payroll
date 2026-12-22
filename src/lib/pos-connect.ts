import type Stripe from "stripe";
import { stripeClient } from "./billing";
import { sql } from "./db";
import { readPosCompany } from "./pos-billing";
import { HttpError } from "./validate";

export const CONNECT_SETUP_MESSAGE =
  "Stripe Connect is not enabled on the Blossom Payroll Stripe account yet. The founder or admin needs to turn on Connect in the Stripe Dashboard (Settings → Connect). Cash POS, catalog, profit and loss, and daily restock still work in the meantime.";

export function isConnectNotEnabledError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("signed up for connect") ||
    message.includes("connect is not enabled") ||
    message.includes("only create new accounts if you've signed up for connect") ||
    message.includes("you can only create connected accounts") ||
    (message.includes("connect") && message.includes("not enabled"))
  );
}

export async function saveConnectFlags(input: {
  companyId: number;
  accountId: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
}): Promise<void> {
  await sql(
    `update companies
     set pos_stripe_account_id = $2,
         pos_stripe_charges_enabled = $3,
         pos_stripe_payouts_enabled = $4
     where id = $1`,
    [input.companyId, input.accountId, input.chargesEnabled, input.payoutsEnabled],
  );
}

export async function companyIdForConnectAccount(accountId: string): Promise<number | null> {
  const rows = await sql<{ id: number }>("select id from companies where pos_stripe_account_id = $1", [accountId]);
  return rows[0]?.id ?? null;
}

async function refreshAccountFlags(stripe: Stripe, companyId: number, accountId: string) {
  let chargesEnabled = false;
  let payoutsEnabled = false;
  try {
    const v2 = await stripe.v2.core.accounts.retrieve(accountId, {
      include: ["configuration.merchant", "defaults"],
    });
    chargesEnabled = v2.configuration?.merchant?.capabilities?.card_payments?.status === "active";
  } catch {
    // Fall through to the Accounts v1 retrieve, which still works for v2 account IDs.
  }
  try {
    const v1 = await stripe.accounts.retrieve(accountId);
    chargesEnabled = chargesEnabled || Boolean(v1.charges_enabled);
    payoutsEnabled = Boolean(v1.payouts_enabled);
  } catch {
    // Keep whatever v2 reported.
  }
  await saveConnectFlags({ companyId, accountId, chargesEnabled, payoutsEnabled });
  return { chargesEnabled, payoutsEnabled };
}

export async function ensureConnectAccount(input: {
  companyId: number;
  companyName: string;
  email: string;
}): Promise<{ accountId: string; chargesEnabled: boolean; payoutsEnabled: boolean }> {
  const stripe = stripeClient();
  if (!stripe) {
    throw new HttpError(503, "Stripe is not configured. Add STRIPE_SECRET_KEY to connect card payouts.");
  }
  const company = await readPosCompany(input.companyId);
  if (company.posStripeAccountId) {
    const flags = await refreshAccountFlags(stripe, input.companyId, company.posStripeAccountId);
    return { accountId: company.posStripeAccountId, ...flags };
  }

  try {
    const account = await stripe.v2.core.accounts.create({
      display_name: input.companyName || "Blossom POS merchant",
      contact_email: input.email || undefined,
      dashboard: "express",
      identity: { country: "us" },
      defaults: {
        currency: "usd",
        responsibilities: {
          fees_collector: "stripe",
          losses_collector: "stripe",
        },
      },
      configuration: {
        merchant: {
          capabilities: {
            card_payments: { requested: true },
          },
        },
      },
      metadata: { companyId: String(input.companyId) },
      include: ["configuration.merchant", "defaults"],
    });
    await saveConnectFlags({
      companyId: input.companyId,
      accountId: account.id,
      chargesEnabled: account.configuration?.merchant?.capabilities?.card_payments?.status === "active",
      payoutsEnabled: false,
    });
    return {
      accountId: account.id,
      chargesEnabled: account.configuration?.merchant?.capabilities?.card_payments?.status === "active",
      payoutsEnabled: false,
    };
  } catch (error) {
    if (isConnectNotEnabledError(error)) {
      throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
    }
    throw error;
  }
}

export async function createConnectOnboardingLink(input: {
  companyId: number;
  companyName: string;
  email: string;
  origin: string;
}): Promise<{ url: string; accountId: string }> {
  const stripe = stripeClient();
  if (!stripe) {
    throw new HttpError(503, "Stripe is not configured. Add STRIPE_SECRET_KEY to connect card payouts.");
  }
  const account = await ensureConnectAccount(input);
  try {
    const link = await stripe.v2.core.accountLinks.create({
      account: account.accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: `${input.origin}/api/pos/connect?refresh=1`,
          return_url: `${input.origin}/pos?connect=return`,
        },
      },
    });
    return { url: link.url, accountId: account.accountId };
  } catch (error) {
    if (isConnectNotEnabledError(error)) {
      throw new HttpError(503, CONNECT_SETUP_MESSAGE, "connect_not_enabled");
    }
    throw error;
  }
}

export async function createConnectDashboardLink(input: {
  companyId: number;
  origin: string;
}): Promise<{ url: string }> {
  const stripe = stripeClient();
  if (!stripe) throw new HttpError(503, "Stripe is not configured.");
  const company = await readPosCompany(input.companyId);
  if (!company.posStripeAccountId) throw new HttpError(400, "Connect a Stripe payout account first.");
  const link = await stripe.v2.core.accountLinks.create({
    account: company.posStripeAccountId,
    use_case: {
      type: "account_dashboard",
      account_dashboard: {
        refresh_url: `${input.origin}/api/pos/connect?dashboard=1`,
      },
    },
  });
  return { url: link.url };
}

export async function syncConnectAccount(companyId: number): Promise<void> {
  const stripe = stripeClient();
  const company = await readPosCompany(companyId);
  if (!stripe || !company.posStripeAccountId) return;
  await refreshAccountFlags(stripe, companyId, company.posStripeAccountId);
}
