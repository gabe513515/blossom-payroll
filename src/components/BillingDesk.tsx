"use client";

import { useEffect, useState } from "react";
import { api, money } from "@/lib/api";
import { Button, ErrorBanner, PageHeader } from "@/components/ui";

type Plan = {
  tier: "starter" | "growth" | "scale";
  name: string;
  employeeLimit: number | null;
  monthlyPrice: number;
  launchPrice: number;
  summary: string;
};

type BillingState = {
  plans: Plan[];
  launchOffer: boolean;
  stripeConfigured: boolean;
  publishableKeyConfigured: boolean;
  setupNote: string | null;
  employeeCount: number;
  customMonthlyPrice: number | null;
  customPricingNote: string;
  subscription: {
    planTier: string | null;
    status: string | null;
    currentPeriodEnd: string | null;
    canManage: boolean;
  };
};

async function openEmbeddedCheckout(publishableKey: string, clientSecret: string) {
  const stripeJs = await loadStripeJs();
  const stripe = stripeJs(publishableKey);
  const checkout = await stripe.initEmbeddedCheckout({ clientSecret });
  checkout.mount("#blossom-embedded-checkout");
}

function loadStripeJs(): Promise<(key: string) => { initEmbeddedCheckout: (input: { clientSecret: string }) => Promise<{ mount: (selector: string) => void }> }> {
  const existing = (window as unknown as { Stripe?: (key: string) => { initEmbeddedCheckout: (input: { clientSecret: string }) => Promise<{ mount: (selector: string) => void }> } }).Stripe;
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.stripe.com/v3/";
    script.onload = () => {
      const loaded = (window as unknown as { Stripe?: (key: string) => { initEmbeddedCheckout: (input: { clientSecret: string }) => Promise<{ mount: (selector: string) => void }> } }).Stripe;
      if (!loaded) reject(new Error("Stripe.js did not load."));
      else resolve(loaded);
    };
    script.onerror = () => reject(new Error("Stripe.js could not be loaded."));
    document.body.appendChild(script);
  });
}

export function BillingDesk() {
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [promoCode, setPromoCode] = useState("");

  async function load() {
    try {
      const result = await api<BillingState>("/api/billing");
      setBilling(result);
      setError("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load billing.";
      if (message === "unauthorized") {
        window.location.replace("/signin");
        return;
      }
      setError(message);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "cancel") setNotice("Checkout was canceled. No payment was taken. Payroll stays locked until payment succeeds.");
    const sessionId = params.get("session_id");
    if (params.get("checkout") === "success" && sessionId) {
      void api<{ paid: boolean; status?: string }>(`/api/billing/checkout/confirm?session_id=${encodeURIComponent(sessionId)}`)
        .then((result) => {
          if (result.paid) {
            setNotice("Payment succeeded. Opening payroll…");
            window.location.replace("/");
            return;
          }
          setNotice("Stripe has not confirmed payment yet. Payroll stays locked until the charge succeeds.");
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not confirm checkout."));
    } else if (params.get("checkout") === "success") {
      setNotice("Checkout finished. Confirming payment…");
    }
    void load();
  }, []);

  async function startCheckout(planTier: Plan["tier"]) {
    setBusy(planTier);
    setError("");
    try {
      const result = await api<{ url?: string; clientSecret?: string; publishableKey?: string }>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          planTier,
          promoCode: promoCode.trim(),
          uiMode: billing?.publishableKeyConfigured ? "embedded" : "hosted",
        }),
      });
      if (result.clientSecret && result.publishableKey) {
        await openEmbeddedCheckout(result.publishableKey, result.clientSecret);
        setBusy("");
        return;
      }
      if (!result.url) throw new Error("Stripe did not return a checkout page.");
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusy("");
    }
  }

  async function openPortal() {
    setBusy("portal");
    setError("");
    try {
      const result = await api<{ url: string }>("/api/billing/portal", { method: "POST" });
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the billing portal.");
      setBusy("");
    }
  }

  if (!billing && !error) {
    return <p className="text-sm text-muted">Loading billing…</p>;
  }

  return (
    <div>
      <PageHeader
        eyebrow="Company owner"
        title="Billing and subscription"
        description="Choose a plan and complete card payment before payroll opens. Enter card details in Stripe Checkout. Access stays locked until the charge succeeds."
      />
      {error ? <ErrorBanner message={error} /> : null}
      <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-muted">
        Plans renew monthly until canceled anytime from Billing → Manage billing or by contacting 432-994-5563.
      </p>
      {notice ? <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep">{notice}</p> : null}
      {billing?.setupNote ? (
        <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-alert">{billing.setupNote}</p>
      ) : null}
      {billing && billing.subscription.status !== "active" && billing.subscription.status !== "trialing" ? (
        <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-muted">
          This company is unpaid. Entering a company name does not open payroll. Complete checkout to unlock the workspace.
        </p>
      ) : null}
      <div id="blossom-embedded-checkout" className="mb-4" />
      {billing?.customMonthlyPrice != null ? (
        <section className="mb-5 rounded-3xl border border-line bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Custom pricing</p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">{money(billing.customMonthlyPrice)} / month</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Blossom Payroll set a custom monthly price for this company. Checkout uses this amount.
            {billing.customPricingNote ? ` ${billing.customPricingNote}` : ""}
          </p>
        </section>
      ) : null}
      {billing && billing.customMonthlyPrice == null ? (
        <section className="mb-5 rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Promo code</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Plans stay at the published monthly price unless you enter a promo code. Leave this blank to pay $49, $99, or $199.
          </p>
          <label className="mt-3 block text-sm">
            Promo code
            <input
              className="mt-1 min-h-11 w-full rounded-2xl border border-line px-3"
              value={promoCode}
              onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
              placeholder="Optional"
            />
          </label>
        </section>
      ) : null}
      {billing ? (
        <section className="mb-5 rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Current subscription</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {billing.subscription.planTier
              ? `${billing.subscription.planTier} · ${billing.subscription.status || "pending"}`
              : "No paid plan is on file yet."}
            {billing.subscription.currentPeriodEnd
              ? ` · renews ${new Date(billing.subscription.currentPeriodEnd).toLocaleDateString("en-US")}`
              : ""}
          </p>
          <p className="mt-1 text-sm text-muted">{billing.employeeCount} active employees on this company.</p>
          {billing.subscription.canManage && billing.stripeConfigured ? (
            <div className="mt-4">
              <Button onClick={() => void openPortal()} disabled={busy !== ""}>
                {busy === "portal" ? "Opening Stripe…" : "Manage billing"}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        {(billing?.plans ?? []).map((plan) => {
          const current = billing?.subscription.planTier === plan.tier && billing.subscription.status === "active";
          const custom = billing?.customMonthlyPrice != null;
          const shownPrice = custom ? billing.customMonthlyPrice : plan.monthlyPrice;
          return (
            <article key={plan.tier} className="rounded-3xl border border-line bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{plan.name}</p>
              <p className="mt-2 font-display text-4xl text-pine-deep">
                {money(shownPrice ?? plan.monthlyPrice)}
                <span className="text-base text-muted"> / month</span>
              </p>
              {custom ? (
                <p className="mt-1 text-sm text-muted">Custom company price. Standard {plan.name} price is {money(plan.monthlyPrice)} / month.</p>
              ) : (
                <p className="mt-1 text-sm text-muted">Published monthly price.</p>
              )}
              <p className="mt-3 text-sm leading-6 text-muted">
                {plan.employeeLimit == null ? "Unlimited employees." : `Up to ${plan.employeeLimit} employees.`} {plan.summary}
              </p>
              <div className="mt-4">
                <Button
                  onClick={() => void startCheckout(plan.tier)}
                  disabled={!billing?.stripeConfigured || busy !== "" || current}
                >
                  {current ? "Current plan" : busy === plan.tier ? "Opening Stripe…" : `Choose ${plan.name}`}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
