"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, money } from "@/lib/api";
import { intervalSuffix, parseBillingInterval, unitAmountForInterval, type BillingInterval } from "@/lib/billing-interval";
import { FIRST_MONTH_ANNUAL_MESSAGE, FIRST_MONTH_PROMO_CODE } from "@/lib/promo-rules";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";

type Plan = {
  tier: "starter" | "growth" | "scale";
  name: string;
  employeeLimit: number | null;
  monthlyPrice: number;
  annualPrice: number;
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
  finalizedPayRunsCount?: number;
  customMonthlyPrice: number | null;
  customPricingNote: string;
  subscription: {
    planTier: string | null;
    status: string | null;
    currentPeriodEnd: string | null;
    canManage: boolean;
    paidAccess?: boolean;
    billingInterval?: BillingInterval;
  };
  posAddon?: {
    name: string;
    monthlyPrice: number;
    annualPrice: number;
    active: boolean;
    billingExempt: boolean;
    subscriptionId: string | null;
    billingInterval?: BillingInterval;
  };
};

type CheckoutStart = {
  url?: string;
  clientSecret?: string;
  publishableKey?: string;
  sessionId?: string;
  unlocked?: boolean;
  planTier?: string;
  promoCode?: string;
};

type AppliedPromo = {
  promoCode: string;
  percentOff: number;
  message: string;
};

type ApplyPromoResult = {
  unlocked?: boolean;
  applied?: boolean;
  posUnlocked?: boolean;
  promoCode?: string;
  percentOff?: number;
  message?: string;
};

type EmbeddedCheckoutHandle = {
  mount: (selector: string) => void;
  destroy?: () => void;
};

type StripeJs = {
  initEmbeddedCheckout?: (input: { clientSecret: string }) => Promise<EmbeddedCheckoutHandle>;
  createEmbeddedCheckoutPage?: (input: { clientSecret: string }) => Promise<EmbeddedCheckoutHandle>;
};

async function openEmbeddedCheckout(publishableKey: string, clientSecret: string) {
  const stripeJs = await loadStripeJs();
  const stripe = stripeJs(publishableKey);
  const create =
    stripe.initEmbeddedCheckout?.bind(stripe) ?? stripe.createEmbeddedCheckoutPage?.bind(stripe);
  if (!create) throw new Error("Embedded Stripe Checkout is not supported in this browser.");
  const checkout = await create({ clientSecret });
  checkout.mount("#blossom-embedded-checkout");
  return checkout;
}

function loadStripeJs(): Promise<(key: string) => StripeJs> {
  const existing = (window as unknown as { Stripe?: (key: string) => StripeJs }).Stripe;
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.stripe.com/v3/";
    script.onload = () => {
      const loaded = (window as unknown as { Stripe?: (key: string) => StripeJs }).Stripe;
      if (!loaded) reject(new Error("Stripe.js did not load."));
      else resolve(loaded);
    };
    script.onerror = () => reject(new Error("Stripe.js could not be loaded."));
    document.body.appendChild(script);
  });
}

async function confirmCheckout(sessionId: string): Promise<{ paid: boolean; status?: string }> {
  let last: { paid: boolean; status?: string } | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    last = await api<{ paid: boolean; status?: string }>(
      `/api/billing/checkout/confirm?session_id=${encodeURIComponent(sessionId)}`,
    );
    if (last.paid) return last;
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
  return last ?? { paid: false };
}

/** Price shown for a billing interval, starting from the monthly price in dollars. */
function priceForInterval(monthlyPrice: number, interval: BillingInterval): number {
  return unitAmountForInterval(Math.round(monthlyPrice * 100), interval) / 100;
}

export function BillingDesk() {
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [embeddedOpen, setEmbeddedOpen] = useState(false);
  const [hostedFallbackPlan, setHostedFallbackPlan] = useState<Plan["tier"] | "">("");
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [includePos, setIncludePos] = useState(false);
  const [requestedPlan, setRequestedPlan] = useState<Plan["tier"] | null>(null);
  const requestedPlanScrolled = useRef(false);
  const embeddedCheckout = useRef<EmbeddedCheckoutHandle | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const promoErrorRef = useRef<HTMLParagraphElement | null>(null);

  function checkoutPromoCode() {
    return (appliedPromo?.promoCode || promoCode).trim();
  }

  /** The first-month-free code only works on monthly billing, so block it in the UI before calling the server. */
  function monthlyOnlyPromoBlocked(intervalValue: BillingInterval) {
    return checkoutPromoCode().toUpperCase() === FIRST_MONTH_PROMO_CODE && intervalValue !== "month";
  }

  function changeInterval(next: BillingInterval) {
    setInterval(next);
    if (monthlyOnlyPromoBlocked(next)) {
      setPromoError(FIRST_MONTH_ANNUAL_MESSAGE);
    } else if (promoError === FIRST_MONTH_ANNUAL_MESSAGE) {
      setPromoError("");
    }
  }

  async function load() {
    try {
      const result = await api<BillingState>("/api/billing");
      setBilling(result);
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
    setInterval(parseBillingInterval(params.get("interval")));
    // Carry over the plan picked on the pricing page or signup (?plan= or the saved choice),
    // and the upgrade suggested by the plan-capacity banner, so the owner sees it highlighted here.
    const fromUrl = (params.get("plan") ?? "").toLowerCase();
    let saved = "";
    try {
      saved = (window.sessionStorage.getItem("blossom-selected-plan") ?? "").toLowerCase();
    } catch {
      saved = "";
    }
    const wanted = fromUrl || saved;
    if (wanted === "starter" || wanted === "growth" || wanted === "scale") setRequestedPlan(wanted);
    if (params.get("bundle") === "pos") {
      setIncludePos(true);
    }
    if (params.get("checkout") === "cancel") {
      setNotice("Checkout was canceled. No payment was taken. Payroll stays locked until payment succeeds.");
    }
    const sessionId = params.get("session_id");
    if (params.get("checkout") === "success" && sessionId) {
      setNotice("Checkout finished. Confirming payment…");
      void confirmCheckout(sessionId)
        .then((result) => {
          if (result.paid) {
            setNotice("Payment succeeded. Opening payroll…");
            window.location.replace("/");
            return;
          }
          setNotice("Stripe has not confirmed payment yet. Payroll stays locked until the charge succeeds.");
          void load();
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not confirm checkout."));
    } else if (params.get("checkout") === "success") {
      setNotice("Checkout finished. Confirming payment…");
    }
    void load();
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [error]);

  useEffect(() => {
    if (!billing || !requestedPlan || requestedPlanScrolled.current) return;
    requestedPlanScrolled.current = true;
    document.getElementById(`billing-plan-${requestedPlan}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [billing, requestedPlan]);

  useEffect(() => {
    if (promoError) promoErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [promoError]);

  useEffect(() => {
    if (!billing) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("bundle") !== "pos") return;
    const target = billing.subscription.paidAccess ? "pos-addon" : "pos-bundle";
    document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [billing]);

  async function openUnlockedWorkspace(promoCodeUsed?: string) {
    setNotice(
      promoCodeUsed
        ? `Promo code ${promoCodeUsed} unlocked this company. Opening payroll…`
        : "This company is unlocked. Opening payroll…",
    );
    await load();
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    window.location.replace("/");
  }

  async function startHostedCheckout(planTier: Plan["tier"]) {
    const result = await api<CheckoutStart>("/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({
        planTier,
        promoCode: checkoutPromoCode(),
        uiMode: "hosted",
        interval,
        includePos,
      }),
    });
    if (result.unlocked) {
      await openUnlockedWorkspace(result.promoCode);
      return;
    }
    if (!result.url) throw new Error("Stripe did not return a checkout page.");
    window.location.href = result.url;
  }

  async function startCheckout(planTier: Plan["tier"], uiMode?: "embedded" | "hosted") {
    if (monthlyOnlyPromoBlocked(interval)) {
      setPromoError(FIRST_MONTH_ANNUAL_MESSAGE);
      return;
    }
    setBusy(planTier);
    setError("");
    setHostedFallbackPlan("");
    try {
      const preferEmbedded = uiMode !== "hosted" && Boolean(billing?.publishableKeyConfigured);
      if (!preferEmbedded) {
        await startHostedCheckout(planTier);
        return;
      }
      const result = await api<CheckoutStart>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          planTier,
          promoCode: checkoutPromoCode(),
          uiMode: "embedded",
          interval,
          includePos,
        }),
      });
      if (result.unlocked) {
        await openUnlockedWorkspace(result.promoCode);
        return;
      }
      if (result.clientSecret && result.publishableKey) {
        try {
          embeddedCheckout.current?.destroy?.();
          embeddedCheckout.current = await openEmbeddedCheckout(result.publishableKey, result.clientSecret);
          setEmbeddedOpen(true);
          setHostedFallbackPlan(planTier);
          setNotice("Enter card details in the Stripe form below. If the form does not load, continue on Stripe's checkout page.");
          setBusy("");
          return;
        } catch {
          await startHostedCheckout(planTier);
          return;
        }
      }
      if (result.url) {
        window.location.href = result.url;
        return;
      }
      await startHostedCheckout(planTier);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusy("");
    }
  }

  async function startPosAddon() {
    if (monthlyOnlyPromoBlocked(interval)) {
      setPromoError(FIRST_MONTH_ANNUAL_MESSAGE);
      return;
    }
    setBusy("pos");
    setError("");
    try {
      const result = await api<CheckoutStart>("/api/pos/addon", {
        method: "POST",
        body: JSON.stringify({ uiMode: "hosted", promoCode: checkoutPromoCode(), interval }),
      });
      if (result.unlocked) {
        setNotice("Blossom POS is unlocked for this company.");
        await load();
        setBusy("");
        return;
      }
      if (!result.url) throw new Error("Stripe did not return a checkout page.");
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start POS checkout.");
      setBusy("");
    }
  }

  async function applyPromoCode() {
    const code = promoCode.trim();
    setPromoError("");
    setError("");
    if (!code) {
      setPromoError("Enter a promo code.");
      return;
    }
    setBusy("promo");
    try {
      const result = await api<ApplyPromoResult>("/api/billing/apply-promo", {
        method: "POST",
        body: JSON.stringify({ promoCode: code, interval }),
      });
      if (result.unlocked) {
        embeddedCheckout.current?.destroy?.();
        embeddedCheckout.current = null;
        setEmbeddedOpen(false);
        await openUnlockedWorkspace(result.promoCode);
        return;
      }
      if (result.applied && result.promoCode && result.percentOff != null) {
        const message = result.message || `Code ${result.promoCode} applied. ${result.percentOff}% off will be included at checkout.`;
        setAppliedPromo({
          promoCode: result.promoCode,
          percentOff: result.percentOff,
          message,
        });
        setNotice(message);
        if (embeddedOpen && hostedFallbackPlan) {
          embeddedCheckout.current?.destroy?.();
          embeddedCheckout.current = null;
          setEmbeddedOpen(false);
          await startCheckout(hostedFallbackPlan);
          return;
        }
      }
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof Error ? err.message : "That promo code is not valid.");
    } finally {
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
      <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-base font-medium text-pine-deep">
        What you see is what you pay. No hidden fees.
      </p>
      <div ref={errorRef} className="sticky top-[5.75rem] z-10 scroll-mt-28 lg:top-4">
        {error ? <ErrorBanner message={error} /> : null}
      </div>
      <section
        id="billing-promo-code"
        className="mb-5 rounded-3xl border-2 border-pine bg-white p-4 shadow-sm sm:p-5"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Promo code</p>
        <h2 className="mt-1 font-display text-2xl text-pine-deep">Have a promo code?</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Enter a code and tap Apply promo code. Complimentary codes unlock payroll and POS immediately.
          After you choose a plan, Stripe Checkout also has an Add promotion code box.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void applyPromoCode();
          }}
        >
          <label className="block min-w-0 flex-1 text-sm">
            Promo code
            <input
              className={`mt-1 min-h-11 w-full rounded-2xl border px-3 text-base ${
                promoError ? "border-red-500 ring-1 ring-red-500" : "border-line"
              }`}
              value={promoCode}
              onChange={(event) => {
                setPromoCode(event.target.value.toUpperCase());
                setPromoError("");
                if (appliedPromo && event.target.value.toUpperCase() !== appliedPromo.promoCode) {
                  setAppliedPromo(null);
                }
              }}
              placeholder="Enter code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={promoError ? true : undefined}
              aria-describedby={promoError ? "billing-promo-error" : appliedPromo ? "billing-promo-applied" : undefined}
            />
          </label>
          <Button type="submit" className="w-full sm:w-auto" disabled={busy !== ""}>
            {busy === "promo" ? "Applying…" : "Apply promo code"}
          </Button>
        </form>
        {promoError ? (
          <p
            id="billing-promo-error"
            ref={promoErrorRef}
            role="alert"
            className="mt-2 text-sm font-semibold text-red-700"
          >
            {promoError}
          </p>
        ) : null}
        {appliedPromo ? (
          <p id="billing-promo-applied" className="mt-3">
            <Badge tone="good">{appliedPromo.message}</Badge>
          </p>
        ) : null}
      </section>
      <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-muted">
        Plans renew monthly, every 2 weeks (26 charges/year), or annually until canceled anytime from Billing → Manage billing or by contacting 432-994-5563. Annual billing is 10× the monthly price and saves 2 months.
      </p>
      {notice ? (
        <p
          role="status"
          className={`mb-4 rounded-2xl border px-4 py-3 text-sm font-medium ${
            notice.toLowerCase().includes("unlocked") ||
            notice.toLowerCase().includes("payment succeeded") ||
            notice.toLowerCase().includes("applied")
              ? "border-green-500 bg-green-50 text-green-800"
              : "border-line bg-white text-pine-deep"
          }`}
        >
          {notice}
        </p>
      ) : null}
      {billing?.setupNote ? (
        <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-alert">{billing.setupNote}</p>
      ) : null}
      {billing && !billing.subscription.paidAccess && billing.subscription.status !== "active" && billing.subscription.status !== "trialing" ? (
        <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-muted">
          This company is unpaid. Entering a company name does not open payroll. Complete checkout to unlock the workspace.
        </p>
      ) : null}
      <div id="blossom-embedded-checkout" className={`mb-4 ${embeddedOpen ? "min-h-[28rem]" : ""}`} />
      {hostedFallbackPlan ? (
        <div className="mb-5">
          <Button
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={() => void startCheckout(hostedFallbackPlan, "hosted")}
            disabled={busy !== ""}
          >
            Continue on Stripe&apos;s checkout page
          </Button>
        </div>
      ) : null}
      {billing?.customMonthlyPrice != null ? (
        <section className="mb-5 rounded-3xl border border-line bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
            {billing.customMonthlyPrice === 0 ? "Complimentary access" : "Custom pricing"}
          </p>
          <h2 className="mt-2 font-display text-3xl text-pine-deep">
            {money(priceForInterval(billing.customMonthlyPrice, interval))}
            {" "}{intervalSuffix(interval)}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {billing.customMonthlyPrice === 0
              ? "This company is unlocked with a complimentary promo code. Payroll stays open with no card charge."
              : "Blossom Payroll set a custom monthly price for this company. Checkout uses this amount."}
            {billing.customPricingNote ? ` ${billing.customPricingNote}` : ""}
          </p>
        </section>
      ) : null}
      {billing ? (
        <section className="mb-5 rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">Current subscription</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {billing.subscription.planTier
              ? `${billing.subscription.planTier} · ${billing.subscription.status || "pending"}${
                  billing.subscription.billingInterval === "year" ? " · annual" : billing.subscription.billingInterval ? " · monthly" : ""
                }`
              : "No paid plan is on file yet."}
            {billing.subscription.currentPeriodEnd
              ? ` · renews ${new Date(billing.subscription.currentPeriodEnd).toLocaleDateString("en-US")}`
              : ""}
          </p>
          <p className="mt-1 text-sm text-muted">{billing.employeeCount} active employees on this company.</p>
          {billing.subscription.canManage && billing.stripeConfigured ? (
            <div className="mt-4">
              <Button className="w-full sm:w-auto" onClick={() => void openPortal()} disabled={busy !== ""}>
                {busy === "portal" ? "Opening Stripe…" : "Manage billing"}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
      {billing &&
      billing.subscription.paidAccess &&
      billing.subscription.billingInterval === "month" &&
      (billing.finalizedPayRunsCount ?? 0) >= 2 ? (
        <section
          aria-label="Annual loyalty upgrade"
          className="mb-5 rounded-3xl border-2 border-pine bg-white p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">
                Loyalty upgrade · {billing.finalizedPayRunsCount} pay runs completed
              </p>
              <h2 className="mt-1 font-display text-2xl text-pine-deep">
                Lock in 2 months free with annual billing
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-muted">
                You&apos;ve run {billing.finalizedPayRunsCount} payrolls on Blossom Payroll. Switch your{" "}
                {billing.subscription.planTier ?? "current"} plan to annual billing now to lock in 2 months free every
                year.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                changeInterval("year");
                const tier = (billing.subscription.planTier as Plan["tier"] | null) ?? "starter";
                void startCheckout(tier);
              }}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white"
            >
              Switch to annual &amp; save 2 months
            </button>
          </div>
        </section>
      ) : null}
      {billing && (billing.subscription.billingInterval !== "year" || interval === "month") ? (
        <section className="mb-5 rounded-3xl border border-pine/30 bg-[#f4f8ff] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Annual billing</p>
              <h2 className="mt-1 font-display text-2xl text-pine-deep">Save 2 months with annual billing</h2>
              <p className="mt-1.5 text-sm leading-6 text-muted">
                Pay once a year and keep 2 months free: Starter $490/yr, Growth $990/yr, or Scale $1,990/yr. You can
                still upgrade or change plans at any time.
              </p>
            </div>
            {interval !== "year" ? (
              <button
                type="button"
                onClick={() => changeInterval("year")}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-pine px-4 text-sm font-semibold text-white"
              >
                View annual plans
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
      <div className="mb-5">
        <BillingIntervalToggle value={interval} onChange={changeInterval} id="billing-interval" />
      </div>
      {billing && !billing.subscription.paidAccess && !billing.posAddon?.active ? (
        <section id="pos-bundle" className="mb-5 scroll-mt-28 rounded-3xl border-2 border-pine bg-white p-4 sm:p-5">
          <label className="flex cursor-pointer flex-col gap-3 sm:flex-row sm:items-start">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-pine"
              checked={includePos}
              onChange={(event) => setIncludePos(event.target.checked)}
            />
            <span className="min-w-0">
              <span className="block font-display text-2xl text-pine-deep">
                Add Blossom POS + Food Waste Bin Charts (+$100/mo or +$1,000/yr)
              </span>
              <span className="mt-2 block text-sm leading-6 text-muted">
                Instant P&amp;L, Daily Restock, and Food Waste Bin Charts that pay for themselves by cutting over-prepping.
                One checkout unlocks payroll and POS together.
              </span>
            </span>
          </label>
        </section>
      ) : null}
      {billing?.posAddon ? (
        <section id="pos-addon" className="mb-5 scroll-mt-28 rounded-3xl border border-line bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Add-on</p>
          <h2 className="mt-2 font-display text-2xl text-pine-deep">Blossom POS + P&L + Daily Restock · $100/mo or $1,000/yr</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Touch-friendly register, live profit and loss, and a daily restock sheet. Each business is the Merchant of
            Record. Card payouts go to the merchant through Stripe Connect. Cash POS works on day one.
            {billing.posAddon.billingExempt ? " This is a complimentary account, so POS can be unlocked with no card charge." : ""}
          </p>
          <p className="mt-2 font-display text-3xl text-pine-deep">
            {money(priceForInterval(billing.posAddon.monthlyPrice, interval))}
            <span className="text-base text-muted"> {intervalSuffix(interval)}</span>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {billing.posAddon.active ? (
              <Link href="/pos" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
                Open POS
              </Link>
            ) : (
              <Button onClick={() => void startPosAddon()} disabled={busy !== ""}>
                {busy === "pos"
                  ? "Opening checkout…"
                  : billing.posAddon.billingExempt
                    ? "Unlock POS"
                    : interval === "year"
                      ? "Add POS for $1,000/yr"
                      : interval === "semimonthly"
                        ? "Add POS for " + money(priceForInterval(100, "semimonthly")) + " every 2 weeks"
                        : "Add POS for $100/mo"}
              </Button>
            )}
          </div>
        </section>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        {(billing?.plans ?? []).map((plan) => {
          const current = billing?.subscription.planTier === plan.tier && billing.subscription.status === "active";
          const requested = !current && requestedPlan === plan.tier;
          const custom = billing?.customMonthlyPrice != null;
          const monthlyShown = custom ? billing.customMonthlyPrice : plan.monthlyPrice;
          const shownPrice = priceForInterval(monthlyShown ?? plan.monthlyPrice, interval);
          return (
            <article
              key={plan.tier}
              id={`billing-plan-${plan.tier}`}
              data-requested-plan={requested ? "true" : undefined}
              className={`scroll-mt-28 rounded-3xl border bg-white p-5 ${
                requested ? "border-2 border-pine ring-2 ring-pine/20" : "border-line"
              }`}
            >
              {requested ? (
                <p className="mb-2 inline-flex rounded-full bg-[#f4f8ff] px-3 py-1 text-xs font-semibold text-pine-deep">
                  {billing?.subscription.paidAccess ? "Suggested upgrade" : "Your selected plan"}
                </p>
              ) : null}
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{plan.name}</p>
              <p className="mt-2 font-display text-4xl text-pine-deep">
                {money(shownPrice ?? plan.monthlyPrice)}
                <span className="text-base text-muted"> {intervalSuffix(interval)}</span>
              </p>
              {custom ? (
                <p className="mt-1 text-sm text-muted">
                  Custom company price. Standard {plan.name} price is {money(plan.monthlyPrice)} / month or {money(plan.annualPrice)} / year.
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted">
                  {money(plan.monthlyPrice)}/mo or {money(plan.annualPrice)}/yr. Annual billing saves 2 months.
                </p>
              )}
              <p className="mt-3 text-sm leading-6 text-muted">
                {plan.employeeLimit == null ? "Unlimited employees." : `Up to ${plan.employeeLimit} employees.`} {plan.summary}
              </p>
              <div className="mt-4">
                <Button
                  className="w-full"
                  onClick={() => void startCheckout(plan.tier)}
                  disabled={busy !== "" || current}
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
