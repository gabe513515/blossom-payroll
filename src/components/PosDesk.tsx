"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, money } from "@/lib/api";
import { computeSaleMath, marginPercent, stockTone } from "@/lib/pos-math";
import { useAccess } from "@/components/AccessProvider";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import { PosBinCharts } from "@/components/PosBinCharts";
import type { BillingInterval } from "@/lib/billing-interval";
import { Badge, Button, ErrorBanner, Field, Modal, PageHeader, inputClass } from "@/components/ui";

type Tab = "register" | "pnl" | "restock" | "bins";

type PosItem = {
  id: number;
  sku: string;
  name: string;
  category: string;
  salePriceCents: number;
  costCents: number;
  stockQty: number;
  parLevel: number;
  reorderPoint: number;
  supplierName: string;
  active: boolean;
};

type CartLine = { item: PosItem; qty: number };

type PosSale = {
  id: number;
  receiptNumber: string;
  paymentMethod: "card" | "cash";
  status: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  customerEmail: string;
  createdAt: string;
  items: Array<{ itemName: string; qty: number; lineTotalCents: number }>;
};

type Status = {
  posAccess: boolean;
  billingExempt: boolean;
  termsAccepted: boolean;
  taxRateBps: number;
  canManage: boolean;
  stripeConfigured: boolean;
  connect: {
    accountId: string | null;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    setupMessage: string;
  };
};

type PnlResponse = {
  label: string;
  summary: {
    grossRevenueCents: number;
    cogsCents: number;
    grossProfitCents: number;
    grossMarginPercent: number;
    salesTaxCollectedCents: number;
    refundsVoidsCents: number;
    netProfitCents: number;
    laborCostCents: number;
  };
  daily: Array<{ date: string; revenueCents: number; profitCents: number }>;
  topSelling: Array<{ name: string; qty: number; revenueCents: number }>;
  highestMargin: Array<{ name: string; marginPercent: number }>;
  lowestMargin: Array<{ name: string; marginPercent: number }>;
};

type RestockRow = {
  id: number;
  name: string;
  sku: string;
  stockQty: number;
  soldToday: number;
  soldLast7Days: number;
  parLevel: number;
  reorderPoint: number;
  suggestedOrderQty: number;
  supplierName: string;
  estimatedRestockCostCents: number;
  reason: string;
};

function cents(value: number): string {
  return money(value / 100);
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function PosDesk() {
  const access = useAccess();
  const [tab, setTab] = useState<Tab>("register");
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<PosItem[]>([]);
  const [sales, setSales] = useState<PosSale[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [discountMode, setDiscountMode] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("0");
  const [tipCents, setTipCents] = useState(0);
  const [customerEmail, setCustomerEmail] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<PosSale | null>(null);
  const [busy, setBusy] = useState("");
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [termsChecked, setTermsChecked] = useState(false);
  const [pnlPeriod, setPnlPeriod] = useState<"today" | "7d" | "30d" | "all">("today");
  const [pnl, setPnl] = useState<PnlResponse | null>(null);
  const [restock, setRestock] = useState<RestockRow[]>([]);
  const [orders, setOrders] = useState<Array<{ id: number; item_name: string; qty_ordered: number; status: string }>>([]);
  const [taxPercent, setTaxPercent] = useState("8.25");
  const [editing, setEditing] = useState<Partial<PosItem> | null>(null);
  const [cashiers, setCashiers] = useState<Array<{ id: number; name: string; cashier: boolean; role: string }>>([]);

  const categories = useMemo(() => ["All", ...new Set(items.map((item) => item.category))], [items]);
  const visibleItems = items.filter((item) => {
    const matchesCategory = category === "All" || item.category === category;
    const haystack = `${item.name} ${item.sku} ${item.category}`.toLowerCase();
    return matchesCategory && haystack.includes(query.trim().toLowerCase());
  });

  const math = useMemo(() => {
    if (!cart.length || !status) return null;
    try {
      return computeSaleMath({
        lines: cart.map((line) => ({
          itemId: line.item.id,
          name: line.item.name,
          sku: line.item.sku,
          qty: line.qty,
          unitPriceCents: line.item.salePriceCents,
          unitCostCents: line.item.costCents,
          stockQty: line.item.stockQty,
        })),
        discountPercent: discountMode === "percent" ? Number(discountValue) || 0 : 0,
        discountCents: discountMode === "amount" ? Math.round((Number(discountValue) || 0) * 100) : 0,
        tipCents,
        taxRateBps: status.taxRateBps,
      });
    } catch {
      return null;
    }
  }, [cart, discountMode, discountValue, tipCents, status]);

  async function loadStatus() {
    const result = await api<Status>("/api/pos/status");
    setStatus(result);
    setTaxPercent((result.taxRateBps / 100).toFixed(2));
    return result;
  }

  async function loadRegister() {
    const [itemResult, saleResult] = await Promise.all([
      api<{ items: PosItem[] }>("/api/pos/items"),
      api<{ sales: PosSale[] }>("/api/pos/sales"),
    ]);
    setItems(itemResult.items);
    setSales(saleResult.sales);
  }

  async function loadPnl(period = pnlPeriod) {
    setPnl(await api<PnlResponse>(`/api/pos/pnl?period=${period}`));
  }

  async function loadRestock() {
    const result = await api<{ sheet: RestockRow[]; orders: Array<{ id: number; item_name: string; qty_ordered: number; status: string }> }>(
      "/api/pos/restock",
    );
    setRestock(result.sheet);
    setOrders(result.orders);
    const itemResult = await api<{ items: PosItem[] }>("/api/pos/items?all=1");
    setItems(itemResult.items);
    if (status?.canManage) {
      const cashierResult = await api<{ employees: Array<{ id: number; name: string; cashier: boolean; role: string }> }>(
        "/api/pos/cashiers",
      );
      setCashiers(cashierResult.employees);
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const next = await loadStatus();
        const params = new URLSearchParams(window.location.search);
        if (params.get("addon") === "cancel") setNotice("POS add-on checkout was canceled.");
        if (params.get("card") === "cancel") setNotice("Card payment was canceled. The cart was not charged.");
        if (params.get("connect") === "return") setNotice("Stripe Connect onboarding returned. Refreshing payout status…");
        if (params.get("addon") === "success" && params.get("session_id")) {
          await api(`/api/pos/addon?session_id=${encodeURIComponent(params.get("session_id")!)}`);
          setNotice("Blossom POS add-on is active.");
          await loadStatus();
        }
        if (params.get("card") === "success" && params.get("session_id")) {
          const confirmed = await api<{ paid: boolean; sale: PosSale }>(
            `/api/pos/sales/confirm?session_id=${encodeURIComponent(params.get("session_id")!)}`,
          );
          if (confirmed.paid) {
            setReceipt(confirmed.sale);
            setCart([]);
            setNotice("Card payment succeeded.");
          }
        }
        if (next.posAccess && next.termsAccepted) {
          await loadRegister();
        }
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not open POS.");
      }
    })();
  }, []);

  useEffect(() => {
    if (!status?.posAccess || !status.termsAccepted || !status.canManage) return;
    if (tab === "pnl") void loadPnl(pnlPeriod).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load P&L."));
    if (tab === "restock") void loadRestock().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load restock."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, pnlPeriod, status?.posAccess, status?.termsAccepted, status?.canManage]);

  function addToCart(item: PosItem) {
    if (item.stockQty <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => line.item.id === item.id);
      if (existing) {
        if (existing.qty >= item.stockQty) return current;
        return current.map((line) => (line.item.id === item.id ? { ...line, qty: line.qty + 1 } : line));
      }
      return [...current, { item, qty: 1 }];
    });
    setCartOpen(true);
  }

  function changeQty(itemId: number, delta: number) {
    setCart((current) =>
      current
        .map((line) => {
          if (line.item.id !== itemId) return line;
          const qty = line.qty + delta;
          if (qty > line.item.stockQty) return line;
          return { ...line, qty };
        })
        .filter((line) => line.qty > 0),
    );
  }

  async function startAddonCheckout() {
    setBusy("addon");
    setError("");
    try {
      const result = await api<{ url?: string; unlocked?: boolean }>("/api/pos/addon", {
        method: "POST",
        body: JSON.stringify({ uiMode: "hosted", interval }),
      });
      if (result.unlocked) {
        setNotice("Blossom POS is unlocked for this company.");
        const next = await loadStatus();
        if (next.termsAccepted) await loadRegister();
        return;
      }
      if (!result.url) throw new Error("Stripe did not return a checkout page.");
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start POS checkout.");
    } finally {
      setBusy("");
    }
  }

  async function acceptTerms() {
    setBusy("terms");
    try {
      await api("/api/pos/terms", { method: "POST", body: JSON.stringify({ accepted: true }) });
      const next = await loadStatus();
      if (next.posAccess) await loadRegister();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save POS terms.");
    } finally {
      setBusy("");
    }
  }

  async function recordCash() {
    if (!math) return;
    setBusy("cash");
    setError("");
    try {
      const result = await api<{ sale: PosSale }>("/api/pos/sales", {
        method: "POST",
        body: JSON.stringify({
          lines: cart.map((line) => ({ itemId: line.item.id, qty: line.qty })),
          discountPercent: discountMode === "percent" ? Number(discountValue) || 0 : 0,
          discountCents: discountMode === "amount" ? Math.round((Number(discountValue) || 0) * 100) : 0,
          tipCents,
          customerEmail,
        }),
      });
      setReceipt(result.sale);
      setCart([]);
      setCartOpen(false);
      await loadRegister();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the cash sale.");
    } finally {
      setBusy("");
    }
  }

  async function chargeCard() {
    setBusy("card");
    setError("");
    try {
      const result = await api<{ url: string }>("/api/pos/sales/card", {
        method: "POST",
        body: JSON.stringify({
          lines: cart.map((line) => ({ itemId: line.item.id, qty: line.qty })),
          discountPercent: discountMode === "percent" ? Number(discountValue) || 0 : 0,
          discountCents: discountMode === "amount" ? Math.round((Number(discountValue) || 0) * 100) : 0,
          tipCents,
          customerEmail,
        }),
      });
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the card payment.");
      setBusy("");
    }
  }

  async function connectStripe() {
    setBusy("connect");
    try {
      const result = await api<{ url: string }>("/api/pos/connect", { method: "POST", body: JSON.stringify({}) });
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Stripe Connect.");
      setBusy("");
    }
  }

  if (error && !status) {
    return (
      <section className="rounded-3xl border border-line bg-card p-5">
        <h1 className="font-display text-3xl text-pine-deep">POS & Inventory</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{error}</p>
      </section>
    );
  }

  if (!status) return <p className="text-sm text-muted">Opening POS…</p>;

  if (!status.posAccess) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          eyebrow="Add-on"
          title="Blossom POS + P&L + Daily Restock"
          description="A $100/month or $1,000/year register, live profit and loss, daily restock, and Food Waste Bin Charts. Cash sales work on day one. Card payouts go to the merchant through Stripe Connect."
        />
        <ErrorBanner message={error} />
        <article className="rounded-3xl border border-line bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom POS + P&L + Daily Restock — $100/mo or $1,000/yr</p>
          <div className="mt-3">
            <BillingIntervalToggle value={interval} onChange={setInterval} id="pos-desk-interval" />
          </div>
          <p className="mt-2 font-display text-4xl text-pine-deep">
            {interval === "year" ? "$1,000" : "$100"}
            <span className="text-base text-muted"> {interval === "year" ? "/ year" : "/ month"}</span>
          </p>
          <p className="mt-3 text-sm leading-6 text-muted">
            Each business is the Merchant of Record. Card processing, KYC, and payouts are provided by Stripe. Complimentary
            and billing-exempt companies can unlock POS immediately.
          </p>
          {access.role === "admin" ? (
            <div className="mt-4">
              <Button className="w-full sm:w-auto" onClick={() => void startAddonCheckout()} disabled={busy !== ""}>
                {busy === "addon"
                  ? "Opening checkout…"
                  : status.billingExempt
                    ? "Unlock POS for this company"
                    : interval === "year"
                      ? "Add POS for $1,000/yr"
                      : "Add POS for $100/mo"}
              </Button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Ask the company owner to activate this add-on from Billing or POS.</p>
          )}
        </article>
      </div>
    );
  }

  if (!status.termsAccepted) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader
          eyebrow="Merchant disclosures"
          title="Accept POS merchant terms"
          description="Before the register opens, confirm that this business is the Merchant of Record for every customer sale."
        />
        <ErrorBanner message={error} />
        <section className="rounded-3xl border border-line bg-white p-5 text-sm leading-6">
          <ul className="list-disc space-y-2 pl-5">
            <li>This business is the sole Merchant of Record for every customer transaction.</li>
            <li>Card processing, identity verification (KYC), and payouts are provided directly by Stripe under the Connected Account Agreement, using Direct Charges, the Express Dashboard, Stripe-managed pricing, and Stripe-managed negative balance liability.</li>
            <li>This merchant is solely responsible for refunds, chargebacks, sales tax rates and remittance, inventory accuracy, product safety and fulfillment, and Stripe Restricted Businesses rules.</li>
          </ul>
          <p className="mt-3">
            Read the full addendum in the <Link href="/terms" className="text-pine underline">Terms of Service</Link>.
          </p>
          {status.canManage ? (
            <>
              <label className="mt-4 flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={termsChecked} onChange={(event) => setTermsChecked(event.target.checked)} />
                <span>I accept the Blossom POS Merchant of Record terms for this business.</span>
              </label>
              <div className="mt-4">
                <Button onClick={() => void acceptTerms()} disabled={!termsChecked || busy !== ""}>
                  {busy === "terms" ? "Saving…" : "Open the register"}
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-4 text-muted">A company admin or manager must accept these terms first.</p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="min-w-0 overflow-x-hidden">
      <PageHeader
        eyebrow="POS & Inventory"
        title="Register, profit, and restock"
        description="Ring sales, watch live margin, and order what will run out. Cash works immediately. Card charges go to this merchant’s Stripe account."
        actions={
          <div className="flex flex-wrap gap-2">
            {(["register", "pnl", "restock", "bins"] as Tab[]).map((item) => {
              if ((item === "pnl" || item === "restock" || item === "bins") && !status.canManage) return null;
              const labels = { register: "Register", pnl: "Profit & Loss", restock: "Daily Restock & Catalog", bins: "Bin Charts" };
              return (
                <Button key={item} variant={tab === item ? "primary" : "secondary"} onClick={() => setTab(item)}>
                  {labels[item]}
                </Button>
              );
            })}
          </div>
        }
      />
      <ErrorBanner message={error} />
      {notice ? <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep">{notice}</p> : null}

      {tab === "register" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section>
            <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input
                className={inputClass}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search items or SKU"
              />
              <Button variant="secondary" onClick={() => setCartOpen(true)}>
                Cart ({cart.reduce((sum, line) => sum + line.qty, 0)})
              </Button>
            </div>
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${category === item ? "bg-pine text-white" : "border border-line bg-white"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            {items.length === 0 ? (
              <p className="rounded-3xl border border-line bg-white p-4 text-sm text-muted">
                No catalog items yet. {status.canManage ? "Open Daily Restock & Catalog to add products or seed samples." : "Ask a manager to add products."}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {visibleItems.map((item) => {
                  const tone = stockTone(item.stockQty, item.reorderPoint, item.parLevel);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addToCart(item)}
                      className="rounded-3xl border border-line bg-white p-3 text-left"
                    >
                      <p className="text-xs uppercase tracking-wide text-copper">{item.category}</p>
                      <p className="mt-1 font-medium text-pine-deep">{item.name}</p>
                      <p className="mt-2 font-display text-2xl text-pine-deep">{cents(item.salePriceCents)}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Badge tone="pine">{marginPercent(item.salePriceCents, item.costCents)}% margin</Badge>
                        <Badge tone={tone}>{item.stockQty} in stock</Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <section className="mt-5 rounded-3xl border border-line bg-white p-4">
              <h2 className="font-medium">Recent sales</h2>
              <ul className="mt-3 grid gap-2">
                {sales.slice(0, 12).map((sale) => (
                  <li key={sale.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
                    <span>
                      {sale.receiptNumber} · {cents(sale.totalCents)} · {sale.paymentMethod} · {sale.status}
                    </span>
                    <span className="flex gap-2">
                      <Button variant="secondary" onClick={() => setReceipt(sale)}>Receipt</Button>
                      {sale.status === "completed" ? (
                        <>
                          <Button variant="secondary" onClick={() => void refundSale(sale.id, "refund")}>Refund</Button>
                          <Button variant="ghost" onClick={() => void refundSale(sale.id, "void")}>Void</Button>
                        </>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </section>

          <aside className={`rounded-3xl border border-line bg-white p-4 lg:sticky lg:top-4 ${cartOpen ? "fixed inset-x-3 bottom-24 z-40 max-h-[70vh] overflow-y-auto shadow-xl lg:static lg:max-h-none" : "hidden lg:block"}`}>
            <CartPanel
              cart={cart}
              math={math}
              discountMode={discountMode}
              discountValue={discountValue}
              tipCents={tipCents}
              customerEmail={customerEmail}
              chargesEnabled={status.connect.chargesEnabled}
              busy={busy}
              onClose={() => setCartOpen(false)}
              onQty={changeQty}
              onDiscountMode={setDiscountMode}
              onDiscountValue={setDiscountValue}
              onTip={setTipCents}
              onEmail={setCustomerEmail}
              onCash={() => void recordCash()}
              onCard={() => void chargeCard()}
            />
          </aside>
        </div>
      ) : null}

      {tab === "pnl" && status.canManage ? (
        <div>
          <div className="mb-4 flex flex-wrap gap-2">
            {([
              ["today", "Today"],
              ["7d", "Last 7 Days"],
              ["30d", "Last 30 Days"],
              ["all", "All Time"],
            ] as const).map(([value, label]) => (
              <Button key={value} variant={pnlPeriod === value ? "primary" : "secondary"} onClick={() => setPnlPeriod(value)}>
                {label}
              </Button>
            ))}
            <Button
              variant="secondary"
              onClick={() => {
                void fetch(`/api/pos/pnl?period=${pnlPeriod}&export=csv`)
                  .then((response) => response.text())
                  .then((csv) => downloadCsv("blossom-pos-pnl.csv", csv));
              }}
            >
              Export CPA P&L CSV
            </Button>
          </div>
          {pnl ? (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Gross Revenue" value={cents(pnl.summary.grossRevenueCents)} />
                <Kpi label="COGS" value={cents(pnl.summary.cogsCents)} />
                <Kpi label="Gross Profit" value={cents(pnl.summary.grossProfitCents)} />
                <Kpi label="Gross Margin %" value={`${pnl.summary.grossMarginPercent}%`} />
                <Kpi label="Sales Tax Collected" value={cents(pnl.summary.salesTaxCollectedCents)} />
                <Kpi label="Refunds/Voids" value={cents(pnl.summary.refundsVoidsCents)} />
                <Kpi label="Payroll Labor Cost" value={cents(pnl.summary.laborCostCents)} />
                <Kpi label="Net Profit" value={cents(pnl.summary.netProfitCents)} />
              </div>
              <section className="mb-4 rounded-3xl border border-line bg-white p-4">
                <h2 className="mb-3 font-medium">Daily revenue vs profit</h2>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pnl.daily.map((day) => ({ ...day, revenue: day.revenueCents / 100, profit: day.profitCents / 100 }))}>
                      <CartesianGrid stroke="#d5e4f6" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="revenue" name="Revenue" fill="#1a6fe0" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="profit" name="Profit" fill="#e2558a" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <div className="grid gap-3 lg:grid-cols-3">
                <RankCard title="Top selling items" rows={pnl.topSelling.map((row) => `${row.name} · ${row.qty} sold · ${cents(row.revenueCents)}`)} />
                <RankCard title="Highest margin items" rows={pnl.highestMargin.map((row) => `${row.name} · ${row.marginPercent}%`)} />
                <RankCard title="Lowest margin items" rows={pnl.lowestMargin.map((row) => `${row.name} · ${row.marginPercent}%`)} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Loading profit and loss…</p>
          )}
        </div>
      ) : null}

      {tab === "bins" && status.canManage ? (
        <PosBinCharts onError={setError} onNotice={setNotice} />
      ) : null}

      {tab === "restock" && status.canManage ? (
        <div className="grid gap-4">
          <section className="rounded-3xl border border-line bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl text-pine-deep">What to order today</h2>
              <Button
                variant="secondary"
                onClick={() => {
                  void fetch("/api/pos/restock?export=csv")
                    .then((response) => response.text())
                    .then((csv) => downloadCsv("blossom-daily-restock.csv", csv));
                }}
              >
                Print / Export Daily Order Sheet (CSV)
              </Button>
            </div>
            {restock.length === 0 ? (
              <p className="text-sm text-muted">Nothing is at or below reorder point, and no item is projected to run out within 3 days.</p>
            ) : (
              <div className="grid gap-2">
                {restock.map((row) => (
                  <article key={row.id} className="rounded-2xl bg-paper p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{row.name}</p>
                        <p className="text-muted">
                          Stock {row.stockQty} · Sold today {row.soldToday} · Last 7 days {row.soldLast7Days} · Par {row.parLevel}
                        </p>
                        <p className="text-muted">
                          Suggested order {row.suggestedOrderQty} · {row.supplierName || "No supplier"} · {cents(row.estimatedRestockCostCents)}
                        </p>
                      </div>
                      <Button onClick={() => void markOrdered(row.id, row.suggestedOrderQty)}>Mark Ordered</Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {orders.filter((order) => order.status === "ordered").length > 0 ? (
              <div className="mt-4">
                <h3 className="font-medium">Open restock orders</h3>
                <ul className="mt-2 grid gap-2">
                  {orders.filter((order) => order.status === "ordered").map((order) => (
                    <li key={order.id} className="flex items-center justify-between gap-2 text-sm">
                      <span>{order.item_name} · {order.qty_ordered} ordered</span>
                      <Button variant="secondary" onClick={() => void receiveOrder(order.id)}>Receive Stock</Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="rounded-3xl border border-line bg-white p-4">
            <div className="mb-3 flex flex-wrap gap-2">
              <h2 className="font-display text-2xl text-pine-deep">Catalog & Stock Manager</h2>
              <Button variant="secondary" onClick={() => setEditing({ category: "General", stockQty: 0, parLevel: 0, reorderPoint: 0, salePriceCents: 0, costCents: 0 })}>
                Add item
              </Button>
              <Button variant="secondary" onClick={() => void seedItems()}>Quick-seed sample products</Button>
            </div>
            <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto]">
              <Field label="Local sales tax %">
                <input className={inputClass} value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)} />
              </Field>
              <div className="flex items-end">
                <Button variant="secondary" onClick={() => void saveTax()}>Save tax rate</Button>
              </div>
            </div>
            <div className="grid gap-2">
              {items.map((item) => (
                <article key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
                  <span>
                    {item.name} · {cents(item.salePriceCents)} · stock {item.stockQty} · {item.active ? "active" : "archived"}
                  </span>
                  <span className="flex gap-2">
                    <Button variant="secondary" onClick={() => setEditing(item)}>Edit</Button>
                    {item.active ? <Button variant="ghost" onClick={() => void archiveItem(item.id)}>Archive</Button> : null}
                  </span>
                </article>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-4">
            <h2 className="font-display text-2xl text-pine-deep">Stripe Connect payouts</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Card payments use Direct Charges on this merchant’s Stripe account. Cash, catalog, P&L, and restock work even
              before Connect is linked.
            </p>
            <p className="mt-2 text-sm">
              {status.connect.chargesEnabled
                ? "Card payments are enabled for this merchant."
                : status.connect.setupMessage}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void connectStripe()} disabled={busy !== ""}>
                {status.connect.accountId ? "Continue Stripe onboarding" : "Connect Stripe payouts"}
              </Button>
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-white p-4">
            <h2 className="font-display text-2xl text-pine-deep">Cashier access</h2>
            <p className="mt-2 text-sm text-muted">Regular employees stay off POS until a manager grants cashier access. P&L and inventory stay with admins and managers.</p>
            <ul className="mt-3 grid gap-2">
              {cashiers.map((employee) => (
                <li key={employee.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>{employee.name} · {employee.role}</span>
                  <Button
                    variant={employee.cashier ? "primary" : "secondary"}
                    onClick={() => void toggleCashier(employee.id, !employee.cashier)}
                  >
                    {employee.cashier ? "Cashier on" : "Grant cashier"}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {receipt ? (
        <Modal title={`Receipt ${receipt.receiptNumber}`} onClose={() => setReceipt(null)}>
          <div id="pos-receipt" className="grid gap-2 text-sm">
            <p className="font-medium">{access.companyName}</p>
            {receipt.items.map((item, index) => (
              <p key={`${item.itemName}-${index}`}>{item.qty} × {item.itemName} · {cents(item.lineTotalCents)}</p>
            ))}
            <p>Subtotal {cents(receipt.subtotalCents)}</p>
            <p>Discount {cents(receipt.discountCents)}</p>
            <p>Tax {cents(receipt.taxCents)}</p>
            <p>Tip {cents(receipt.tipCents)}</p>
            <p className="font-medium">Total {cents(receipt.totalCents)}</p>
            <p>Paid by {receipt.paymentMethod}</p>
          </div>
          <div className="mt-4 grid gap-2">
            <input className={inputClass} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="Customer email" />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => window.print()}>Print</Button>
              <Button onClick={() => void emailReceipt(receipt.id)}>Email Receipt</Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {editing ? (
        <Modal title={editing.id ? "Edit item" : "Add item"} onClose={() => setEditing(null)}>
          <ItemForm
            item={editing}
            onSave={(item) => void saveItem(item)}
          />
        </Modal>
      ) : null}
    </div>
  );

  async function refundSale(id: number, action: "refund" | "void") {
    try {
      await api(`/api/pos/sales/${id}`, { method: "POST", body: JSON.stringify({ action, restoreInventory: true }) });
      await loadRegister();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update that sale.");
    }
  }

  async function emailReceipt(id: number) {
    try {
      await api(`/api/pos/sales/${id}`, { method: "POST", body: JSON.stringify({ action: "email", email: customerEmail }) });
      setNotice("Receipt email requested.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not email the receipt.");
    }
  }

  async function markOrdered(itemId: number, qty: number) {
    await api("/api/pos/restock", { method: "POST", body: JSON.stringify({ action: "order", itemId, qty }) });
    await loadRestock();
  }

  async function receiveOrder(orderId: number) {
    await api("/api/pos/restock", { method: "POST", body: JSON.stringify({ action: "receive", orderId }) });
    await loadRestock();
  }

  async function seedItems() {
    await api("/api/pos/items", { method: "POST", body: JSON.stringify({ seed: true }) });
    await loadRestock();
    await loadRegister();
  }

  async function saveTax() {
    await api("/api/pos/settings", { method: "POST", body: JSON.stringify({ taxRatePercent: Number(taxPercent) }) });
    await loadStatus();
  }

  async function saveItem(item: Partial<PosItem>) {
    await api("/api/pos/items", {
      method: item.id ? "PATCH" : "POST",
      body: JSON.stringify({
        id: item.id,
        sku: item.sku ?? "",
        name: item.name ?? "",
        category: item.category ?? "General",
        salePriceCents: item.salePriceCents ?? 0,
        costCents: item.costCents ?? 0,
        stockQty: item.stockQty ?? 0,
        parLevel: item.parLevel ?? 0,
        reorderPoint: item.reorderPoint ?? 0,
        supplierName: item.supplierName ?? "",
      }),
    });
    setEditing(null);
    await loadRestock();
  }

  async function archiveItem(id: number) {
    await api("/api/pos/items", { method: "PATCH", body: JSON.stringify({ id, archive: true, name: "archived", salePriceCents: 0 }) });
    await loadRestock();
  }

  async function toggleCashier(employeeId: number, cashier: boolean) {
    await api("/api/pos/cashiers", { method: "POST", body: JSON.stringify({ employeeId, cashier }) });
    await loadRestock();
  }
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 font-display text-3xl text-pine-deep">{value}</p>
    </section>
  );
}

function RankCard({ title, rows }: { title: string; rows: string[] }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <h2 className="mb-3 font-medium">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted">No sales in this period.</p> : (
        <ul className="grid gap-2 text-sm">{rows.map((row) => <li key={row}>{row}</li>)}</ul>
      )}
    </section>
  );
}

function CartPanel({
  cart,
  math,
  discountMode,
  discountValue,
  tipCents,
  customerEmail,
  chargesEnabled,
  busy,
  onClose,
  onQty,
  onDiscountMode,
  onDiscountValue,
  onTip,
  onEmail,
  onCash,
  onCard,
}: {
  cart: CartLine[];
  math: ReturnType<typeof computeSaleMath> | null;
  discountMode: "percent" | "amount";
  discountValue: string;
  tipCents: number;
  customerEmail: string;
  chargesEnabled: boolean;
  busy: string;
  onClose: () => void;
  onQty: (itemId: number, delta: number) => void;
  onDiscountMode: (mode: "percent" | "amount") => void;
  onDiscountValue: (value: string) => void;
  onTip: (cents: number) => void;
  onEmail: (value: string) => void;
  onCash: () => void;
  onCard: () => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-2xl text-pine-deep">Cart</h2>
        <button type="button" className="text-sm text-muted lg:hidden" onClick={onClose}>Close</button>
      </div>
      {cart.length === 0 ? <p className="text-sm text-muted">Tap a product to start a sale.</p> : null}
      <ul className="grid gap-2">
        {cart.map((line) => (
          <li key={line.item.id} className="flex items-center justify-between gap-2 text-sm">
            <span>{line.item.name}</span>
            <span className="flex items-center gap-2">
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" onClick={() => onQty(line.item.id, -1)}>-</button>
              <span>{line.qty}</span>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" onClick={() => onQty(line.item.id, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-2">
        <div className="flex gap-2">
          <Button variant={discountMode === "percent" ? "primary" : "secondary"} onClick={() => onDiscountMode("percent")}>Discount %</Button>
          <Button variant={discountMode === "amount" ? "primary" : "secondary"} onClick={() => onDiscountMode("amount")}>Discount $</Button>
        </div>
        <input className={inputClass} value={discountValue} onChange={(event) => onDiscountValue(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          {[0, 100, 200, 300].map((tip) => (
            <Button key={tip} variant={tipCents === tip ? "primary" : "secondary"} onClick={() => onTip(tip)}>
              {tip === 0 ? "No tip" : cents(tip)}
            </Button>
          ))}
        </div>
        <input className={inputClass} value={customerEmail} onChange={(event) => onEmail(event.target.value)} placeholder="Customer email (optional)" />
      </div>
      {math ? (
        <div className="mt-3 grid gap-1 text-sm">
          <p>Subtotal {cents(math.subtotalCents)}</p>
          <p>Discount {cents(math.discountCents)}</p>
          <p>Tax {cents(math.taxCents)}</p>
          <p>Tip {cents(math.tipCents)}</p>
          <p className="font-medium">Total {cents(math.totalCents)}</p>
        </div>
      ) : null}
      <div className="mt-4 grid gap-2">
        <Button onClick={onCard} disabled={!math || busy !== "" || !chargesEnabled}>
          {busy === "card" ? "Opening Stripe…" : chargesEnabled ? "Charge Card (Stripe)" : "Charge Card (connect Stripe first)"}
        </Button>
        <Button variant="secondary" onClick={onCash} disabled={!math || busy !== ""}>
          {busy === "cash" ? "Recording…" : "Record Cash Sale"}
        </Button>
      </div>
    </div>
  );
}

function ItemForm({ item, onSave }: { item: Partial<PosItem>; onSave: (item: Partial<PosItem>) => void }) {
  const [draft, setDraft] = useState(item);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <Field label="Name"><input className={inputClass} value={draft.name ?? ""} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field label="SKU"><input className={inputClass} value={draft.sku ?? ""} onChange={(event) => setDraft({ ...draft, sku: event.target.value })} /></Field>
      <Field label="Category"><input className={inputClass} value={draft.category ?? ""} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></Field>
      <Field label="Sale price $"><input className={inputClass} value={((draft.salePriceCents ?? 0) / 100).toString()} onChange={(event) => setDraft({ ...draft, salePriceCents: Math.round(Number(event.target.value) * 100) })} /></Field>
      <Field label="Cost $"><input className={inputClass} value={((draft.costCents ?? 0) / 100).toString()} onChange={(event) => setDraft({ ...draft, costCents: Math.round(Number(event.target.value) * 100) })} /></Field>
      <Field label="Stock"><input className={inputClass} value={String(draft.stockQty ?? 0)} onChange={(event) => setDraft({ ...draft, stockQty: Number(event.target.value) })} /></Field>
      <Field label="Par level"><input className={inputClass} value={String(draft.parLevel ?? 0)} onChange={(event) => setDraft({ ...draft, parLevel: Number(event.target.value) })} /></Field>
      <Field label="Reorder point"><input className={inputClass} value={String(draft.reorderPoint ?? 0)} onChange={(event) => setDraft({ ...draft, reorderPoint: Number(event.target.value) })} /></Field>
      <Field label="Supplier"><input className={inputClass} value={draft.supplierName ?? ""} onChange={(event) => setDraft({ ...draft, supplierName: event.target.value })} /></Field>
      <Button type="submit">Save item</Button>
    </form>
  );
}
