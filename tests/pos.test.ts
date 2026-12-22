import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { companyHasPosAccess, posAddonCheckoutParams, readPosCompany, unlockPosAddon } from "../src/lib/pos-billing";
import { isPosHostname, posHostKeepsPath, posSubdomainRewritePath } from "../src/lib/pos-host";
import {
  aggregatePosPnl,
  buildDailyRestockSheet,
  computeSaleMath,
  decrementStock,
  suggestedOrderQty,
} from "../src/lib/pos-math";
import {
  createPosSale,
  dailyRestockSheet,
  getPosItem,
  listPosItems,
  listPosSalesInRange,
  refundOrVoidSale,
  salesToPnlRecords,
  seedSamplePosItems,
} from "../src/lib/pos";
import { businessToday } from "../src/lib/dates";
import { createSessionCookie } from "../src/lib/session";
import { GET as getPosStatus } from "../src/app/api/pos/status/route";
import { POST as cashSale } from "../src/app/api/pos/sales/route";

async function paidCompany(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "POS Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "office", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email };
}

describe("POS sale math", () => {
  it("computes tax, discount, COGS, and gross profit", () => {
    const math = computeSaleMath({
      lines: [
        { itemId: 1, name: "Latte", sku: "COF-002", qty: 2, unitPriceCents: 525, unitCostCents: 140, stockQty: 8 },
        { itemId: 2, name: "Mug", sku: "MER-002", qty: 1, unitPriceCents: 1600, unitCostCents: 500, stockQty: 2 },
      ],
      discountPercent: 10,
      tipCents: 200,
      taxRateBps: 825,
    });
    assert.equal(math.subtotalCents, 2650);
    assert.equal(math.discountCents, 265);
    assert.equal(math.taxableCents, 2385);
    assert.equal(math.taxCents, 197);
    assert.equal(math.tipCents, 200);
    assert.equal(math.totalCents, 2782);
    assert.equal(math.cogsCents, 780);
    assert.equal(math.grossProfitCents, 1605);
  });

  it("decrements stock and rejects oversells", () => {
    assert.equal(decrementStock(8, 2), 6);
    assert.throws(() => decrementStock(1, 2), /Not enough stock/);
  });
});

describe("POS restock and P&L", () => {
  it("flags items at reorder point or projected to run out within 3 days", () => {
    const sheet = buildDailyRestockSheet([
      {
        id: 1,
        name: "Latte",
        sku: "COF-002",
        stockQty: 8,
        parLevel: 24,
        reorderPoint: 8,
        costCents: 140,
        supplierName: "West Texas Roasters",
        soldToday: 3,
        soldLast7Days: 21,
      },
      {
        id: 2,
        name: "Tote",
        sku: "MER-001",
        stockQty: 12,
        parLevel: 10,
        reorderPoint: 3,
        costCents: 650,
        supplierName: "Prairie Goods",
        soldToday: 0,
        soldLast7Days: 1,
      },
      {
        id: 3,
        name: "Mug",
        sku: "MER-002",
        stockQty: 4,
        parLevel: 8,
        reorderPoint: 1,
        costCents: 500,
        supplierName: "Prairie Goods",
        soldToday: 2,
        soldLast7Days: 14,
      },
    ]);
    assert.equal(sheet.length, 2);
    assert.equal(sheet[0]?.name, "Mug");
    assert.equal(suggestedOrderQty(24, 8), 16);
    assert.equal(sheet.find((row) => row.name === "Latte")?.suggestedOrderQty, 16);
    assert.equal(sheet.find((row) => row.name === "Mug")?.reason, "runout_3_days");
  });

  it("aggregates completed sales and ignores pending card checkouts", () => {
    const summary = aggregatePosPnl(
      [
        {
          status: "completed",
          createdAt: "2026-12-22T15:00:00.000Z",
          subtotalCents: 2000,
          discountCents: 200,
          taxCents: 149,
          tipCents: 100,
          totalCents: 2049,
          cogsCents: 600,
          grossProfitCents: 1200,
        },
        {
          status: "refunded",
          createdAt: "2026-12-22T16:00:00.000Z",
          subtotalCents: 500,
          discountCents: 0,
          taxCents: 41,
          tipCents: 0,
          totalCents: 541,
          cogsCents: 100,
          grossProfitCents: 400,
        },
        {
          status: "pending",
          createdAt: "2026-12-22T17:00:00.000Z",
          subtotalCents: 900,
          discountCents: 0,
          taxCents: 74,
          tipCents: 0,
          totalCents: 974,
          cogsCents: 200,
          grossProfitCents: 700,
        },
      ],
      300,
    );
    assert.equal(summary.grossRevenueCents, 1800);
    assert.equal(summary.cogsCents, 600);
    assert.equal(summary.grossProfitCents, 1200);
    assert.equal(summary.grossMarginPercent, 66.7);
    assert.equal(summary.salesTaxCollectedCents, 149);
    assert.equal(summary.refundsVoidsCents, 500);
    assert.equal(summary.laborCostCents, 300);
    assert.equal(summary.netProfitCents, 900);
  });
});

describe("POS billing, subdomain, and cash sale flow", () => {
  it("builds a $100 POS add-on Checkout session with the SaaS tax code", () => {
    const params = posAddonCheckoutParams({
      origin: "https://blossompayroll.com",
      customerId: "cus_pos",
      companyId: 7,
      uiMode: "hosted",
    });
    assert.equal(params.mode, "subscription");
    assert.equal(params.line_items?.[0]?.price_data?.unit_amount, 10000);
    assert.equal(params.line_items?.[0]?.price_data?.product_data?.tax_code, "txcd_10103001");
    assert.deepEqual(params.managed_payments, { enabled: false });
    assert.equal(params.metadata?.addon, "pos");
    assert.equal(params.allow_promotion_codes, true);
    const discounted = posAddonCheckoutParams({
      origin: "https://blossompayroll.com",
      customerId: "cus_pos",
      companyId: 7,
      uiMode: "hosted",
      coupon: "blossom-promo-launch50",
    });
    assert.deepEqual(discounted.discounts, [{ coupon: "blossom-promo-launch50" }]);
    assert.equal(discounted.allow_promotion_codes, undefined);
  });

  it("rewrites pos.blossompayroll.com home to /pos and keeps auth and legal paths", () => {
    assert.equal(isPosHostname("pos.blossompayroll.com"), true);
    assert.equal(isPosHostname("blossompayroll.com"), false);
    assert.equal(posSubdomainRewritePath("/"), "/pos");
    assert.equal(posSubdomainRewritePath("/pos"), null);
    assert.equal(posHostKeepsPath("/api/pos/status"), true);
    assert.equal(posHostKeepsPath("/signin"), true);
    assert.equal(posHostKeepsPath("/billing"), true);
    assert.equal(posHostKeepsPath("/terms"), true);
    assert.equal(posHostKeepsPath("/privacy"), true);
  });

  it("lets a billing-exempt company ring a cash sale, decrement stock, and restore it on refund", async () => {
    const owner = await paidCompany("pos-cash");
    const company = await readPosCompany(owner.companyId);
    assert.equal(companyHasPosAccess(company), true);
    await unlockPosAddon(owner.companyId);
    await sql("update companies set pos_terms_accepted_at = now() where id = $1", [owner.companyId]);
    await seedSamplePosItems(owner.companyId);
    const latte = (await listPosItems(owner.companyId)).find((item) => item.sku === "COF-002");
    assert.ok(latte);
    const sale = await createPosSale({
      companyId: owner.companyId,
      cashierSub: "password:1",
      paymentMethod: "cash",
      status: "completed",
      lines: [{ itemId: latte.id, qty: 2 }],
      tipCents: 100,
    });
    assert.equal(sale.status, "completed");
    assert.equal(sale.cogsCents, 280);
    assert.equal((await getPosItem(owner.companyId, latte.id)).stockQty, latte.stockQty - 2);
    await refundOrVoidSale({
      companyId: owner.companyId,
      saleId: sale.id,
      status: "refunded",
      restoreInventory: true,
    });
    assert.equal((await getPosItem(owner.companyId, latte.id)).stockQty, latte.stockQty);

    const status = await getPosStatus(
      new Request("http://127.0.0.1/api/pos/status", { headers: { cookie: owner.cookie } }),
    );
    assert.equal(status.status, 200);
    const cash = await cashSale(
      new Request("http://127.0.0.1/api/pos/sales", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: owner.cookie },
        body: JSON.stringify({ lines: [{ itemId: latte.id, qty: 1 }], tipCents: 0 }),
      }),
    );
    assert.equal(cash.status, 200);

    const today = businessToday();
    const todaySales = await listPosSalesInRange(owner.companyId, today, today);
    assert.ok(todaySales.some((row) => row.status === "completed"));
    const todayPnl = aggregatePosPnl(salesToPnlRecords(todaySales));
    assert.ok(todayPnl.grossRevenueCents > 0);
    const restock = await dailyRestockSheet(owner.companyId);
    assert.ok(restock.some((row) => row.soldToday > 0) || todaySales.length > 0);
  });
});
