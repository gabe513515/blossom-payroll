"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { findItemByBarcodeSku } from "@/lib/pos-barcode";
import { printPosReceipt, supportsDirectEscPos, triggerCashDrawerKick } from "@/lib/pos-escpos";
import type { ReceiptPaperWidth } from "@/lib/pos-receipt";
import { useAccess } from "@/components/AccessProvider";
import { BillingIntervalToggle } from "@/components/BillingIntervalToggle";
import { PosBinCharts } from "@/components/PosBinCharts";
import { KitchenDisplay, StaffPinClock, ZReportPanel, printKitchenTicket, orderTypeLabel } from "@/components/PosServicePanels";
import { formatPriceForInterval, intervalSuffix, type BillingInterval } from "@/lib/billing-interval";
import { Badge, Button, ErrorBanner, Field, Modal, PageHeader, inputClass } from "@/components/ui";
import { enqueuePosOfflineSale, readPosOfflineQueue, writePosOfflineQueue, type QueuedPosSale } from "@/lib/pos-offline-queue";

type Tab = "register" | "kitchen" | "zreport" | "pnl" | "restock" | "bins" | "hardware";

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
  orderType?: "counter" | "dine_in" | "takeout" | "drive_thru";
  status: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  customerEmail: string;
  createdAt: string;
  items: Array<{ itemName: string; sku?: string; qty: number; unitPriceCents?: number; lineTotalCents: number }>;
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
  hardware: {
    stripeTerminalLocationId: string | null;
    stripeTerminalReaderId: string | null;
    stripeTerminalReaderLabel: string | null;
    receiptPaperWidth: ReceiptPaperWidth;
    autoOpenCashDrawer: boolean;
  };
};

type TerminalReader = {
  id: string;
  label: string;
  deviceType: string;
  status: string;
  location: string | null;
  ipAddress: string | null;
  serialNumber: string | null;
};

type PendingTerminalPayment = {
  saleId: number;
  receiptNumber: string;
  totalCents: number;
  paymentIntentId: string;
  readerId: string | null;
  status: string;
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
  const [offlineQueue, setOfflineQueue] = useState<QueuedPosSale[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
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
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scanNotice, setScanNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingTerminal, setPendingTerminal] = useState<PendingTerminalPayment | null>(null);
  const [readers, setReaders] = useState<TerminalReader[]>([]);
  const [readerRegCode, setReaderRegCode] = useState("");
  const [readerLabel, setReaderLabel] = useState("Countertop Reader");
  const [paperWidth, setPaperWidth] = useState<ReceiptPaperWidth>("80mm");
  const [orderType, setOrderType] = useState<"counter" | "dine_in" | "takeout" | "drive_thru">("counter");
  const [autoOpenDrawer, setAutoOpenDrawer] = useState(false);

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
    if (result.hardware) {
      setPaperWidth(result.hardware.receiptPaperWidth);
      setAutoOpenDrawer(result.hardware.autoOpenCashDrawer);
    }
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

  async function loadHardware() {
    try {
      const data = await api<{
        connectReady: boolean;
        hardware: Status["hardware"];
        readers: TerminalReader[];
      }>("/api/pos/terminal/readers");
      setReaders(data.readers);
      setPaperWidth(data.hardware.receiptPaperWidth);
      setAutoOpenDrawer(data.hardware.autoOpenCashDrawer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load hardware settings.");
    }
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
    if (!status?.posAccess || !status.termsAccepted) return;
    if (tab === "hardware") void loadHardware();
    if (!status.canManage) return;
    if (tab === "pnl") void loadPnl(pnlPeriod).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load P&L."));
    if (tab === "restock") void loadRestock().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load restock."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, pnlPeriod, status?.posAccess, status?.termsAccepted, status?.canManage]);

  useEffect(() => {
    if (!pendingTerminal) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (cancelled) return;
      void confirmTerminalPayment(pendingTerminal, true);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTerminal?.paymentIntentId]);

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

  async function syncOfflineQueue() {
    const queued = readPosOfflineQueue();
    setOfflineQueue(queued);
    if (queued.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    setSyncingOffline(true);
    setError("");
    const remaining: QueuedPosSale[] = [];
    let syncedCount = 0;
    for (const entry of queued) {
      try {
        await api<{ sale: PosSale }>("/api/pos/sales", {
          method: "POST",
          body: JSON.stringify(entry.payload),
        });
        syncedCount += 1;
      } catch {
        remaining.push(entry);
      }
    }
    writePosOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (syncedCount > 0) {
      setNotice(`Synced ${syncedCount} offline cash sale${syncedCount === 1 ? "" : "s"}.`);
      await loadRegister().catch(() => {});
    }
    if (remaining.length > 0) {
      setError(`${remaining.length} queued offline sale${remaining.length === 1 ? "" : "s"} still waiting to sync. Check Wi-Fi and click Retry Sync.`);
    }
    setSyncingOffline(false);
  }

  useEffect(() => {
    setOfflineQueue(readPosOfflineQueue());
    const handleOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function recordCash() {
    if (!math) return;
    const payload = {
      lines: cart.map((line) => ({ itemId: line.item.id, qty: line.qty })),
      discountPercent: discountMode === "percent" ? Number(discountValue) || 0 : 0,
      discountCents: discountMode === "amount" ? Math.round((Number(discountValue) || 0) * 100) : 0,
      tipCents,
      customerEmail,
      orderType,
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const next = enqueuePosOfflineSale({ totalCents: math.totalCents, payload });
      setOfflineQueue(next);
      setCart([]);
      setCartOpen(false);
      setNotice("Saved cash sale to the offline sync queue. It will upload as soon as Wi-Fi returns.");
      return;
    }
    setBusy("cash");
    setError("");
    try {
      const result = await api<{ sale: PosSale }>("/api/pos/sales", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setReceipt(result.sale);
      setCart([]);
      setCartOpen(false);
      await loadRegister();
    } catch (err) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const next = enqueuePosOfflineSale({ totalCents: math.totalCents, payload });
        setOfflineQueue(next);
        setCart([]);
        setCartOpen(false);
        setNotice("Connection dropped. Saved cash sale to the offline sync queue.");
      } else {
        setError(err instanceof Error ? err.message : "Could not record the cash sale.");
      }
    } finally {
      setBusy("");
    }
  }

  // Keyboard-wedge barcode scanners type the code quickly and finish with Enter.
  // Listen on the whole register so staff do not have to click the Quick-Scan box first.
  const scanItemsRef = useRef(items);
  scanItemsRef.current = items;
  const scanBufferRef = useRef<{ text: string; lastAt: number }>({ text: "", lastAt: 0 });
  useEffect(() => {
    if (tab !== "register") return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && target === barcodeInputRef.current) return;
      const now = Date.now();
      const buffer = scanBufferRef.current;
      if (event.key === "Enter") {
        const code = buffer.text;
        buffer.text = "";
        // Only treat fast bursts (scanner speed) as scans, so normal typing + Enter is untouched.
        if (code.length < 3 || now - buffer.lastAt > 120) return;
        event.preventDefault();
        const matched = findItemByBarcodeSku(
          scanItemsRef.current.map((item) => ({ ...item, archived: !item.active })),
          code,
        );
        if (matched) {
          addToCart(matched);
          setScanNotice({ tone: "ok", text: `Scanned ${matched.name} (SKU ${matched.sku})` });
        } else {
          setScanNotice({ tone: "error", text: `No active item matches SKU "${code}".` });
        }
        return;
      }
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
      if (now - buffer.lastAt > 120) buffer.text = "";
      buffer.text += event.key;
      buffer.lastAt = now;
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [tab]);

  function handleBarcodeScan(event: React.FormEvent) {
    event.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;
    const matched = findItemByBarcodeSku(
      items.map((item) => ({ ...item, archived: !item.active })),
      code,
    );
    if (matched) {
      addToCart(matched);
      const nextQty = (cart.find((line) => line.item.id === matched.id)?.qty ?? 0) + 1;
      setScanNotice({ tone: "ok", text: `Added ${matched.name} (SKU ${matched.sku}) · qty ${nextQty}` });
    } else {
      setScanNotice({ tone: "error", text: `No active item matches SKU "${code}".` });
    }
    setBarcodeInput("");
    barcodeInputRef.current?.focus();
  }

  async function chargeTerminal() {
    setBusy("terminal");
    setError("");
    setNotice("");
    try {
      const result = await api<{
        sale: PosSale;
        paymentIntentId: string;
        readerId: string | null;
        readerActionStatus: string | null;
      }>("/api/pos/terminal/charge", {
        method: "POST",
        body: JSON.stringify({
          lines: cart.map((line) => ({ itemId: line.item.id, qty: line.qty })),
          discountPercent: discountMode === "percent" ? Number(discountValue) || 0 : 0,
          discountCents: discountMode === "amount" ? Math.round((Number(discountValue) || 0) * 100) : 0,
          tipCents,
          customerEmail,
          orderType,
        }),
      });
      setPendingTerminal({
        saleId: result.sale.id,
        receiptNumber: result.sale.receiptNumber,
        totalCents: result.sale.totalCents,
        paymentIntentId: result.paymentIntentId,
        readerId: result.readerId,
        status: result.readerActionStatus ?? "requires_payment_method",
      });
      setNotice(
        result.readerId
          ? "Sent to Stripe Terminal reader. Have the customer tap, insert, or swipe their card."
          : "Terminal PaymentIntent created. Pair a reader in Hardware & Readers or confirm once paid.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the Terminal reader payment.");
    } finally {
      setBusy("");
    }
  }

  async function confirmTerminalPayment(pending: PendingTerminalPayment, silent = false) {
    if (!silent) setBusy("terminal-confirm");
    try {
      const result = await api<{ paid: boolean; status: string; sale: PosSale }>("/api/pos/terminal/complete", {
        method: "POST",
        body: JSON.stringify({
          saleId: pending.saleId,
          paymentIntentId: pending.paymentIntentId,
        }),
      });
      if (result.paid) {
        setPendingTerminal(null);
        setReceipt(result.sale);
        setCart([]);
        setDiscountValue("0");
        setTipCents(0);
        setCartOpen(false);
        setNotice(`Terminal payment succeeded for ${result.sale.receiptNumber}.`);
        await loadRegister();
      } else if (!silent) {
        setPendingTerminal({ ...pending, status: result.status });
        setNotice(`Waiting on reader (status: ${result.status}).`);
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not confirm Terminal payment.");
      }
    } finally {
      if (!silent) setBusy("");
    }
  }

  async function handlePrintThermal(sale: PosSale, preferDirectEscPos = false) {
    const result = await printPosReceipt(
      {
        ...sale,
        items: sale.items.map((item) => ({
          itemName: item.itemName,
          sku: item.sku,
          qty: item.qty,
          unitPriceCents: item.unitPriceCents ?? Math.round(item.lineTotalCents / Math.max(1, item.qty)),
          lineTotalCents: item.lineTotalCents,
        })),
      },
      {
        companyName: access.companyName || "Blossom POS",
        paperWidth,
      },
      {
        openCashDrawer: sale.paymentMethod === "cash" && autoOpenDrawer,
        preferDirectEscPos,
      },
    );
    setNotice(result.message);
  }

  async function handleOpenCashDrawer() {
    setError("");
    const result = await triggerCashDrawerKick();
    if (result.ok) {
      setNotice(result.message);
    } else {
      setError(result.message);
    }
  }

  async function registerReader(event: React.FormEvent) {
    event.preventDefault();
    setBusy("register-reader");
    setError("");
    setNotice("");
    try {
      const result = await api<{ reader: TerminalReader; hardware: Status["hardware"] }>("/api/pos/terminal/readers", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          registrationCode: readerRegCode,
          label: readerLabel,
        }),
      });
      setReaderRegCode("");
      setNotice(`Paired Stripe Terminal reader "${result.reader.label}".`);
      await Promise.all([loadStatus(), loadHardware()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register Stripe Terminal reader.");
    } finally {
      setBusy("");
    }
  }

  async function selectReader(reader: TerminalReader | null) {
    setBusy("select-reader");
    setError("");
    try {
      await api("/api/pos/terminal/readers", {
        method: "POST",
        body: JSON.stringify({
          action: "select",
          readerId: reader ? reader.id : null,
          readerLabel: reader ? reader.label : null,
          locationId: reader?.location ?? undefined,
        }),
      });
      setNotice(reader ? `Active reader set to "${reader.label}".` : "Cleared active Terminal reader.");
      await Promise.all([loadStatus(), loadHardware()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update active reader.");
    } finally {
      setBusy("");
    }
  }

  async function saveHardwarePrefs() {
    setBusy("save-hardware");
    setError("");
    try {
      await api("/api/pos/terminal/readers", {
        method: "POST",
        body: JSON.stringify({
          action: "hardware",
          receiptPaperWidth: paperWidth,
          autoOpenCashDrawer: autoOpenDrawer,
        }),
      });
      setNotice(`Saved receipt width (${paperWidth}) and cash drawer preference.`);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save hardware preferences.");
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
          orderType,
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
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom POS + P&L + Daily Restock · $100/mo or $1,000/yr</p>
          <div className="mt-3">
            <BillingIntervalToggle value={interval} onChange={setInterval} id="pos-desk-interval" />
          </div>
          <p className="mt-2 font-display text-4xl text-pine-deep">
            {interval === "year" ? "$1,000" : interval === "semimonthly" ? formatPriceForInterval(100, "semimonthly") : "$100"}
            <span className="text-base text-muted"> {intervalSuffix(interval)}</span>
          </p>
          <p className="mt-3 text-sm leading-6 text-muted">
            Each business is the Merchant of Record. Card processing, KYC, and payouts are provided by Stripe. Complimentary
            accounts can unlock POS immediately.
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
                      : interval === "semimonthly"
                        ? "Add POS for " + formatPriceForInterval(100, "semimonthly") + " every 2 weeks"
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
            {(["register", "kitchen", "zreport", "pnl", "restock", "bins", "hardware"] as Tab[]).map((item) => {
              if ((item === "pnl" || item === "restock" || item === "bins" || item === "zreport") && !status.canManage) return null;
              const labels = {
                register: "Register",
                kitchen: "Kitchen Display",
                zreport: "Z-Report",
                pnl: "Profit & Loss",
                restock: "Daily Restock & Catalog",
                bins: "Bin Charts",
                hardware: "Hardware & Readers",
              };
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
      {offlineQueue.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-copper/40 bg-[#fff8ee] px-4 py-3 text-sm text-pine-deep"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warn">Pending Offline Sync Queue ({offlineQueue.length})</Badge>
            <span>
              {offlineQueue.length} offline cash ticket{offlineQueue.length === 1 ? "" : "s"} waiting to sync.
            </span>
          </div>
          <Button type="button" variant="secondary" disabled={syncingOffline} onClick={() => void syncOfflineQueue()}>
            {syncingOffline ? "Syncing…" : "Retry Sync"}
          </Button>
        </div>
      ) : null}
      {notice ? <p className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm text-pine-deep">{notice}</p> : null}

      {tab === "register" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3" role="group" aria-label="Order type">
              <span className="text-sm font-medium text-pine-deep">Order type</span>
              {(["counter", "dine_in", "takeout", "drive_thru"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={orderType === type}
                  onClick={() => setOrderType(type)}
                  className={`min-h-11 rounded-full px-4 text-sm ${orderType === type ? "bg-pine text-white" : "border border-line bg-white"}`}
                >
                  {orderTypeLabel(type)}
                </button>
              ))}
            </div>
            <form onSubmit={handleBarcodeScan} className="mb-3 rounded-2xl border border-line bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={barcodeInputRef}
                  className={`${inputClass} flex-1 min-w-[200px]`}
                  value={barcodeInput}
                  onChange={(event) => setBarcodeInput(event.target.value)}
                  placeholder="Quick-Scan Barcode or exact SKU + Enter"
                  aria-label="Barcode or SKU quick-scan"
                />
                <Button type="submit" variant="secondary">Add SKU</Button>
                <Button type="button" variant="secondary" onClick={() => void handleOpenCashDrawer()}>
                  Open Cash Drawer
                </Button>
              </div>
              {scanNotice ? (
                <p
                  className={`mt-2 text-xs font-medium ${scanNotice.tone === "ok" ? "text-pine-deep" : "text-copper"}`}
                  role="status"
                >
                  {scanNotice.text}
                </p>
              ) : null}
            </form>
            {pendingTerminal ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pine bg-white p-3 text-sm">
                <div>
                  <p className="font-medium text-pine-deep">
                    Terminal payment pending · {pendingTerminal.receiptNumber} · {cents(pendingTerminal.totalCents)}
                  </p>
                  <p className="text-xs text-muted">
                    {pendingTerminal.readerId
                      ? `Waiting for tap/chip on reader (${pendingTerminal.status}). Auto-checking every 2.5s…`
                      : `Status: ${pendingTerminal.status}`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => void confirmTerminalPayment(pendingTerminal)} disabled={busy !== ""}>
                    {busy === "terminal-confirm" ? "Checking…" : "Confirm Payment"}
                  </Button>
                  <Button variant="secondary" onClick={() => setPendingTerminal(null)}>Dismiss</Button>
                </div>
              </div>
            ) : null}
            <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input
                aria-label="Search items or SKU"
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
              readerLabel={status.hardware?.stripeTerminalReaderLabel ?? null}
              onCash={() => void recordCash()}
              onCard={() => void chargeCard()}
              onTerminal={() => void chargeTerminal()}
            />
          </aside>
        </div>
      ) : null}

      {tab === "kitchen" ? <KitchenDisplay paperWidth={paperWidth} /> : null}
      {tab === "zreport" && status.canManage ? <ZReportPanel /> : null}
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

      {tab === "hardware" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <StaffPinClock canManage={status.canManage} employees={cashiers.map((c) => ({ id: c.id, name: c.name }))} />
          </div>
          <section className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">Stripe Terminal Countertop Reader</h2>
            <p className="mt-2 text-sm text-muted">
              Pair an internet-connected Stripe Terminal reader (BBPOS WisePOS E or Stripe Reader S700) to take tap and chip
              payments directly on your connected Stripe account. In Stripe test mode, enter{" "}
              <code className="rounded bg-paper px-1.5 py-0.5 text-xs">simulated-wpe</code> as the registration code.
            </p>
            <div className="mt-3 rounded-2xl bg-paper p-3 text-sm">
              <p className="font-medium text-pine-deep">
                Active reader:{" "}
                {status.hardware?.stripeTerminalReaderId
                  ? `${status.hardware.stripeTerminalReaderLabel || "Countertop Reader"} (${status.hardware.stripeTerminalReaderId})`
                  : "None paired yet"}
              </p>
              {status.hardware?.stripeTerminalLocationId ? (
                <p className="mt-1 text-xs text-muted">Location ID: {status.hardware.stripeTerminalLocationId}</p>
              ) : null}
            </div>
            {!status.connect.chargesEnabled ? (
              <div className="mt-4 grid gap-2">
                <p className="text-sm text-muted">{status.connect.setupMessage}</p>
                {status.canManage ? (
                  <div>
                    <Button onClick={() => void connectStripe()} disabled={busy !== ""}>
                      {status.connect.accountId ? "Continue Stripe Connect onboarding" : "Connect Stripe payouts"}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                {status.canManage ? (
                  <form onSubmit={(event) => void registerReader(event)} className="mt-4 grid gap-3">
                    <Field label="Reader registration code">
                      <input
                        className={inputClass}
                        value={readerRegCode}
                        onChange={(event) => setReaderRegCode(event.target.value)}
                        placeholder="e.g. simulated-wpe or pairing code on reader screen"
                      />
                    </Field>
                    <Field label="Reader label">
                      <input
                        className={inputClass}
                        value={readerLabel}
                        onChange={(event) => setReaderLabel(event.target.value)}
                        placeholder="Front Counter Reader"
                      />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={busy !== "" || !readerRegCode.trim()}>
                        {busy === "register-reader" ? "Registering…" : "Register & Pair Reader"}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => void loadHardware()}>
                        Refresh Readers
                      </Button>
                    </div>
                  </form>
                ) : null}
                {readers.length > 0 ? (
                  <div className="mt-4">
                    <h3 className="text-sm font-medium text-pine-deep">Registered readers on this Stripe account</h3>
                    <ul className="mt-2 grid gap-2">
                      {readers.map((reader) => {
                        const selected = status.hardware?.stripeTerminalReaderId === reader.id;
                        return (
                          <li
                            key={reader.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm"
                          >
                            <div>
                              <p className="font-medium">{reader.label}</p>
                              <p className="text-xs text-muted">
                                {reader.deviceType} · {reader.status}
                                {reader.ipAddress ? ` · ${reader.ipAddress}` : ""}
                              </p>
                            </div>
                            {status.canManage ? (
                              <Button
                                variant={selected ? "primary" : "secondary"}
                                onClick={() => void selectReader(selected ? null : reader)}
                                disabled={busy !== ""}
                              >
                                {selected ? "Active (Clear)" : "Use Reader"}
                              </Button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-2xl text-pine-deep">Thermal Receipts, Cash Drawer & Barcode Scanner</h2>
            <p className="mt-2 text-sm text-muted">
              Format receipts for 80mm or 58mm thermal printers, trigger standard ESC/POS cash-drawer kick pulses
              (ESC p 0 25 250) via WebSerial/WebUSB, or fall back to the thermal browser print dialog on any OS.
            </p>
            <div className="mt-4 grid gap-3">
              <div>
                <p className="mb-2 text-sm font-medium text-pine-deep">Receipt paper width</p>
                <div className="flex gap-2">
                  {(["80mm", "58mm"] as ReceiptPaperWidth[]).map((width) => (
                    <Button
                      key={width}
                      variant={paperWidth === width ? "primary" : "secondary"}
                      onClick={() => setPaperWidth(width)}
                      disabled={!status.canManage}
                    >
                      {width} thermal
                    </Button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={autoOpenDrawer}
                  onChange={(event) => setAutoOpenDrawer(event.target.checked)}
                  disabled={!status.canManage}
                />
                Include cash-drawer kick pulse on direct ESC/POS cash receipts
              </label>
              <div className="flex flex-wrap gap-2">
                {status.canManage ? (
                  <Button onClick={() => void saveHardwarePrefs()} disabled={busy !== ""}>
                    {busy === "save-hardware" ? "Saving…" : "Save Hardware Settings"}
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => void handleOpenCashDrawer()}>
                  Open Cash Drawer
                </Button>
              </div>
              <p className="text-xs text-muted">
                {supportsDirectEscPos()
                  ? "Direct ESC/POS (WebSerial/WebUSB) is available in this browser."
                  : "WebSerial/WebUSB is not available in this browser. Blossom POS will use the formatted 80mm/58mm thermal print window automatically."}
              </p>
            </div>
            <div className="mt-5 rounded-2xl bg-paper p-3 text-sm">
              <p className="font-medium text-pine-deep">USB Barcode Scanner</p>
              <p className="mt-1 text-xs text-muted">
                Any USB keyboard-wedge barcode scanner works out of the box: click the Quick-Scan box at the top of the
                Register tab and scan an item’s SKU to add or increment it in the cart immediately.
              </p>
            </div>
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
            <input aria-label="Customer email for receipt (optional)" className={inputClass} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="Customer email" />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  printKitchenTicket(
                    {
                      receiptNumber: receipt.receiptNumber,
                      orderType: receipt.orderType ?? "counter",
                      items: receipt.items.map((item) => ({ name: item.itemName, qty: item.qty })),
                    },
                    paperWidth,
                  )
                }
              >
                Print Kitchen Ticket ({paperWidth})
              </Button>
              <Button variant="secondary" onClick={() => void handlePrintThermal(receipt, false)}>
                Print Thermal Receipt ({paperWidth})
              </Button>
              {supportsDirectEscPos() ? (
                <Button variant="secondary" onClick={() => void handlePrintThermal(receipt, true)}>
                  Direct ESC/POS Print
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void handleOpenCashDrawer()}>
                Open Cash Drawer
              </Button>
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
  readerLabel,
  busy,
  onClose,
  onQty,
  onDiscountMode,
  onDiscountValue,
  onTip,
  onEmail,
  onCash,
  onCard,
  onTerminal,
}: {
  cart: CartLine[];
  math: ReturnType<typeof computeSaleMath> | null;
  discountMode: "percent" | "amount";
  discountValue: string;
  tipCents: number;
  customerEmail: string;
  chargesEnabled: boolean;
  readerLabel: string | null;
  busy: string;
  onClose: () => void;
  onQty: (itemId: number, delta: number) => void;
  onDiscountMode: (mode: "percent" | "amount") => void;
  onDiscountValue: (value: string) => void;
  onTip: (cents: number) => void;
  onEmail: (value: string) => void;
  onCash: () => void;
  onCard: () => void;
  onTerminal: () => void;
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
        <input aria-label="Customer email for receipt (optional)" className={inputClass} value={customerEmail} onChange={(event) => onEmail(event.target.value)} placeholder="Customer email (optional)" />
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
        <Button onClick={onTerminal} disabled={!math || busy !== "" || !chargesEnabled}>
          {busy === "terminal"
            ? "Sending to reader…"
            : chargesEnabled
              ? readerLabel
                ? `Tap / Chip Reader (${readerLabel})`
                : "Tap / Chip Reader (Stripe Terminal)"
              : "Tap / Chip Reader (connect Stripe first)"}
        </Button>
        <Button variant="secondary" onClick={onCard} disabled={!math || busy !== "" || !chargesEnabled}>
          {busy === "card" ? "Opening Stripe…" : chargesEnabled ? "Stripe Checkout Link" : "Stripe Checkout (connect Stripe first)"}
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
