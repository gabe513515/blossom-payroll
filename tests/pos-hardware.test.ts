import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type Stripe from "stripe";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";
import { getPosItem, listPosItems, seedSamplePosItems } from "../src/lib/pos";
import { saveConnectFlags } from "../src/lib/pos-connect";
import { findItemByBarcodeSku } from "../src/lib/pos-barcode";
import {
  buildEscPosReceipt,
  buildThermalReceiptHtml,
  ESC_POS_CASH_DRAWER_KICK,
  formatReceiptTextLines,
  receiptCharWidth,
} from "../src/lib/pos-receipt";
import {
  completeTerminalCharge,
  createTerminalCharge,
  createTerminalConnectionToken,
  listTerminalReaders,
  readPosHardwareConfig,
  registerTerminalReader,
  savePosHardwareConfig,
} from "../src/lib/pos-terminal";
import { POST as postConnectionToken } from "../src/app/api/pos/terminal/connection-token/route";
import { GET as getTerminalReaders, POST as postTerminalReaders } from "../src/app/api/pos/terminal/readers/route";
import { POST as postTerminalCharge } from "../src/app/api/pos/terminal/charge/route";
import { GET as getPosStatus } from "../src/app/api/pos/status/route";

async function setupPosCompany(label: string) {
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Hardware Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} Co`, accountSub(account), email, "self", "office", "weekly");
  await sql(
    "update companies set subscription_status = 'active', billing_exempt = true, pos_addon_active = true, tax_state = 'TX' where id = $1",
    [company.id],
  );
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      name: "Hardware Owner",
      email,
      emailVerified: true,
    })
  ).split(";")[0];
  return { company, account, cookie, sub: accountSub(account) };
}

function createMockStripe() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  let piStatus: string = "requires_payment_method";
  let lastPiMetadata: Record<string, string> = {};

  const mock = {
    terminal: {
      connectionTokens: {
        create: async (params: unknown, opts: unknown) => {
          calls.push({ method: "connectionTokens.create", args: [params, opts] });
          return { secret: "pst_test_secret_123" };
        },
      },
      locations: {
        list: async (params: unknown, opts: unknown) => {
          calls.push({ method: "locations.list", args: [params, opts] });
          return { data: [] };
        },
        create: async (params: unknown, opts: unknown) => {
          calls.push({ method: "locations.create", args: [params, opts] });
          return { id: "tml_mock_001", display_name: "Main Register" };
        },
      },
      readers: {
        list: async (params: unknown, opts: unknown) => {
          calls.push({ method: "readers.list", args: [params, opts] });
          return {
            data: [
              {
                id: "tmr_mock_001",
                label: "Front Counter",
                device_type: "bbpos_wisepos_e",
                status: "online",
                location: "tml_mock_001",
                ip_address: "192.168.1.42",
                serial_number: "WPE-1234",
              },
            ],
          };
        },
        create: async (params: { label?: string; location?: string }, opts: unknown) => {
          calls.push({ method: "readers.create", args: [params, opts] });
          return {
            id: "tmr_mock_001",
            label: params.label ?? "Countertop Reader",
            device_type: "bbpos_wisepos_e",
            status: "online",
            location: params.location ?? "tml_mock_001",
            ip_address: "192.168.1.42",
            serial_number: "WPE-1234",
          };
        },
        processPaymentIntent: async (readerId: string, params: unknown, opts: unknown) => {
          calls.push({ method: "readers.processPaymentIntent", args: [readerId, params, opts] });
          return {
            id: readerId,
            action: { status: "in_progress", type: "process_payment_intent" },
          };
        },
      },
    },
    paymentIntents: {
      create: async (params: { metadata?: Record<string, string> }, opts: unknown) => {
        calls.push({ method: "paymentIntents.create", args: [params, opts] });
        lastPiMetadata = params.metadata ?? {};
        return {
          id: "pi_terminal_mock_001",
          client_secret: "pi_terminal_mock_001_secret_xyz",
          status: piStatus,
          metadata: lastPiMetadata,
        };
      },
      retrieve: async (id: string, params: unknown, opts: unknown) => {
        calls.push({ method: "paymentIntents.retrieve", args: [id, params, opts] });
        return {
          id,
          status: piStatus,
          metadata: lastPiMetadata,
        };
      },
    },
  };

  return {
    stripe: mock as unknown as Stripe,
    calls,
    setPiStatus: (next: string) => {
      piStatus = next;
    },
  };
}

describe("POS hardware settings & Stripe Terminal", () => {
  it("persists receipt paper width, cash drawer flag, and reader config", async () => {
    const { company, cookie } = await setupPosCompany("hw-prefs");

    const initial = await readPosHardwareConfig(company.id);
    assert.equal(initial.receiptPaperWidth, "80mm");
    assert.equal(initial.autoOpenCashDrawer, false);
    assert.equal(initial.stripeTerminalReaderId, null);

    await savePosHardwareConfig(company.id, {
      receiptPaperWidth: "58mm",
      autoOpenCashDrawer: true,
      stripeTerminalLocationId: "tml_123",
      stripeTerminalReaderId: "tmr_456",
      stripeTerminalReaderLabel: "Drive-Thru Reader",
    });

    const saved = await readPosHardwareConfig(company.id);
    assert.equal(saved.receiptPaperWidth, "58mm");
    assert.equal(saved.autoOpenCashDrawer, true);
    assert.equal(saved.stripeTerminalLocationId, "tml_123");
    assert.equal(saved.stripeTerminalReaderId, "tmr_456");
    assert.equal(saved.stripeTerminalReaderLabel, "Drive-Thru Reader");

    await assert.rejects(
      () => savePosHardwareConfig(company.id, { receiptPaperWidth: "40mm" as "80mm" }),
      /80mm or 58mm/,
    );

    const statusRes = await getPosStatus(
      new Request("https://blossompayroll.com/api/pos/status", { headers: { cookie } }),
    );
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      hardware: { receiptPaperWidth: string; autoOpenCashDrawer: boolean; stripeTerminalReaderId: string | null };
    };
    assert.equal(statusJson.hardware.receiptPaperWidth, "58mm");
    assert.equal(statusJson.hardware.autoOpenCashDrawer, true);
    assert.equal(statusJson.hardware.stripeTerminalReaderId, "tmr_456");

    // Update via API route POST /api/pos/terminal/readers (action=hardware)
    const patchRes = await postTerminalReaders(
      new Request("https://blossompayroll.com/api/pos/terminal/readers", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "hardware", receiptPaperWidth: "80mm", autoOpenCashDrawer: false }),
      }),
    );
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as { hardware: { receiptPaperWidth: string; autoOpenCashDrawer: boolean } };
    assert.equal(patchJson.hardware.receiptPaperWidth, "80mm");
    assert.equal(patchJson.hardware.autoOpenCashDrawer, false);
  });

  it("blocks Terminal token/charge routes with 409 when Stripe Connect is not ready", async () => {
    const { cookie } = await setupPosCompany("hw-guard");

    const tokenRes = await postConnectionToken(
      new Request("https://blossompayroll.com/api/pos/terminal/connection-token", {
        method: "POST",
        headers: { cookie },
      }),
    );
    assert.equal(tokenRes.status, 409);

    const chargeRes = await postTerminalCharge(
      new Request("https://blossompayroll.com/api/pos/terminal/charge", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ lines: [{ itemId: 1, qty: 1 }] }),
      }),
    );
    assert.equal(chargeRes.status, 409);

    // GET readers gracefully returns connectReady: false along with hardware prefs
    const readersRes = await getTerminalReaders(
      new Request("https://blossompayroll.com/api/pos/terminal/readers", { headers: { cookie } }),
    );
    assert.equal(readersRes.status, 200);
    const readersJson = (await readersRes.json()) as { connectReady: boolean; readers: unknown[] };
    assert.equal(readersJson.connectReady, false);
    assert.deepEqual(readersJson.readers, []);
  });

  it("runs mocked Stripe Terminal register, connection token, charge, and idempotent completion with inventory decrement", async () => {
    const { company, sub } = await setupPosCompany("hw-terminal-flow");
    await saveConnectFlags({
      companyId: company.id,
      accountId: "acct_connect_mock_1",
      chargesEnabled: true,
      payoutsEnabled: true,
    });
    await seedSamplePosItems(company.id);
    const items = await listPosItems(company.id);
    assert.ok(items.length > 0);
    const targetItem = items[0];
    const stockBefore = targetItem.stockQty;

    const { stripe, calls, setPiStatus } = createMockStripe();

    // 1. Register reader
    const reg = await registerTerminalReader(
      {
        companyId: company.id,
        companyName: company.name,
        registrationCode: "simulated-wpe",
        label: "Front Counter",
      },
      stripe,
    );
    assert.equal(reg.reader.id, "tmr_mock_001");
    assert.equal(reg.hardware.stripeTerminalLocationId, "tml_mock_001");
    assert.equal(reg.hardware.stripeTerminalReaderId, "tmr_mock_001");

    // 2. Connection token uses connected account + saved location
    const token = await createTerminalConnectionToken(company.id, stripe);
    assert.equal(token.secret, "pst_test_secret_123");
    assert.equal(token.locationId, "tml_mock_001");

    // 3. List readers
    const listed = await listTerminalReaders(company.id, stripe);
    assert.equal(listed.readers.length, 1);
    assert.equal(listed.readers[0].deviceType, "bbpos_wisepos_e");

    // 4. Create terminal charge -> pending sale, card_present PI, dispatched to reader
    const charged = await createTerminalCharge(
      {
        companyId: company.id,
        cashierSub: sub,
        companyName: company.name,
        lines: [{ itemId: targetItem.id, qty: 2 }],
        tipCents: 150,
      },
      stripe,
    );
    assert.equal(charged.sale.status, "pending");
    assert.equal(charged.paymentIntentId, "pi_terminal_mock_001");
    assert.equal(charged.readerId, "tmr_mock_001");
    assert.equal(charged.readerActionStatus, "in_progress");
    assert.ok(calls.some((c) => c.method === "readers.processPaymentIntent"));

    // Stock has NOT decremented while still pending
    const midItem = await getPosItem(company.id, targetItem.id);
    assert.equal(midItem.stockQty, stockBefore);

    // 5. Complete before tap -> paid: false
    const pendingCheck = await completeTerminalCharge(
      { companyId: company.id, saleId: charged.sale.id },
      stripe,
    );
    assert.equal(pendingCheck.paid, false);

    // 6. Customer taps card -> PI succeeds -> sale completes and decrements stock by 2
    setPiStatus("succeeded");
    const completed = await completeTerminalCharge(
      { companyId: company.id, saleId: charged.sale.id },
      stripe,
    );
    assert.equal(completed.paid, true);
    assert.equal(completed.sale.status, "completed");

    const afterItem = await getPosItem(company.id, targetItem.id);
    assert.equal(afterItem.stockQty, stockBefore - 2);

    // 7. Calling complete a second time is idempotent (no double decrement)
    const repeat = await completeTerminalCharge(
      { companyId: company.id, paymentIntentId: charged.paymentIntentId },
      stripe,
    );
    assert.equal(repeat.paid, true);
    const afterRepeat = await getPosItem(company.id, targetItem.id);
    assert.equal(afterRepeat.stockQty, stockBefore - 2);
  });
});

describe("Thermal receipts (80mm / 58mm), ESC/POS cash drawer, and USB barcode scanner", () => {
  const sampleSale = {
    receiptNumber: "POS-2026-0042",
    createdAt: "2026-12-23T18:30:00Z",
    paymentMethod: "cash" as const,
    status: "completed",
    subtotalCents: 1450,
    discountCents: 150,
    taxCents: 107,
    tipCents: 200,
    totalCents: 1607,
    customerEmail: "guest@example.com",
    notes: "Extra napkins <script>alert(1)</script>",
    items: [
      { itemName: "Iced Latte", sku: "LAT-01", qty: 2, unitPriceCents: 525, lineTotalCents: 1050 },
      { itemName: "Butter Croissant", sku: "CROI-02", qty: 1, unitPriceCents: 400, lineTotalCents: 400 },
    ],
  };

  it("formats 80mm and 58mm thermal HTML safely with @page size rules", () => {
    assert.equal(receiptCharWidth("80mm"), 42);
    assert.equal(receiptCharWidth("58mm"), 32);

    const html80 = buildThermalReceiptHtml(sampleSale, { companyName: "Blossom Cafe", paperWidth: "80mm" });
    assert.match(html80, /@page { size: 80mm auto; margin: 0; }/);
    assert.match(html80, /POS-2026-0042/);
    assert.ok(html80.includes("$16.07"));
    assert.equal(html80.includes("<script>"), false);
    assert.ok(html80.includes("&lt;script&gt;"));

    const html58 = buildThermalReceiptHtml(sampleSale, { companyName: "Blossom Cafe", paperWidth: "58mm" });
    assert.match(html58, /@page { size: 58mm auto; margin: 0; }/);

    const lines58 = formatReceiptTextLines(sampleSale, { companyName: "Blossom Cafe", paperWidth: "58mm" });
    assert.ok(lines58.every((line) => line.length <= 32));
  });

  it("builds valid ESC/POS receipt bytes and exact cash-drawer kick pulse (ESC p 0 25 250)", () => {
    assert.deepEqual(Array.from(ESC_POS_CASH_DRAWER_KICK), [0x1b, 0x70, 0x00, 0x19, 0xfa]);

    const withoutKick = buildEscPosReceipt(sampleSale, { companyName: "Blossom Cafe", paperWidth: "80mm" }, {
      openCashDrawer: false,
      cutPaper: true,
    });
    assert.equal(withoutKick[0], 0x1b);
    assert.equal(withoutKick[1], 0x40); // ESC @ init
    // Ends with GS V 66 0 partial cut
    assert.deepEqual(Array.from(withoutKick.slice(-4)), [0x1d, 0x56, 0x42, 0x00]);

    const withKick = buildEscPosReceipt(sampleSale, { companyName: "Blossom Cafe", paperWidth: "58mm" }, {
      openCashDrawer: true,
      cutPaper: true,
    });
    assert.deepEqual(Array.from(withKick.slice(-5)), [0x1b, 0x70, 0x00, 0x19, 0xfa]);
    const textPayload = new TextDecoder().decode(withKick);
    assert.ok(textPayload.includes("POS-2026-0042"));
    assert.ok(textPayload.includes("$16.07"));
  });

  it("matches exact case-insensitive SKU for USB barcode scanner and skips archived/blank items", () => {
    const catalog = [
      { id: 1, sku: "LAT-01", name: "Iced Latte", archived: false },
      { id: 2, sku: "OLD-99", name: "Discontinued Mug", archived: true },
      { id: 3, sku: "", name: "Custom Item", archived: false },
    ];
    assert.equal(findItemByBarcodeSku(catalog, "lat-01")?.id, 1);
    assert.equal(findItemByBarcodeSku(catalog, "  LAT-01  ")?.id, 1);
    assert.equal(findItemByBarcodeSku(catalog, "OLD-99"), null);
    assert.equal(findItemByBarcodeSku(catalog, ""), null);
    assert.equal(findItemByBarcodeSku(catalog, "UNKNOWN-SKU"), null);
  });

  it("keeps public POS copy accurate about hardware and never leaks FIRSTMONTH", () => {
    const publicCopy = readFileSync("src/lib/pos-public.ts", "utf8");
    assert.match(publicCopy, /Stripe Terminal/);
    assert.match(publicCopy, /80mm/);
    assert.match(publicCopy, /58mm/);
    assert.ok(publicCopy.includes("ESC/POS"));
    assert.match(publicCopy, /USB barcode scanner|USB keyboard-wedge barcode scanner/i);
    assert.equal(/FIRSTMONTH/i.test(publicCopy), false);
  });
});
