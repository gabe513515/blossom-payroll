import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { unlockPosAddon } from "../src/lib/pos-billing";
import { createPosSale, seedSamplePosItems, upsertPosItem } from "../src/lib/pos";
import {
  buildHourlyBinChart,
  computeFoodCostVariance,
  foodCostPercent,
  overPrepVariance,
  recommendedBinPar,
  wasteCostCents,
  zonedDateTimeParts,
  zoneCompletedSales,
  type BinCatalogItem,
  type BinSaleLine,
} from "../src/lib/pos-bin-charts";
import { createBinPrepLog, loadBinChartsPayload, readBinSettings, saveBinSettings } from "../src/lib/pos-bin-store";
import { createSessionCookie } from "../src/lib/session";
import { GET as getBinCharts } from "../src/app/api/pos/bin-charts/route";
import { PUT as putBinSettings } from "../src/app/api/pos/bin-charts/settings/route";
import { POST as postBinLog } from "../src/app/api/pos/bin-charts/logs/route";
import { DELETE as deleteBinLog } from "../src/app/api/pos/bin-charts/logs/[id]/route";

async function paidCompany(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Bin Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "restaurant", "weekly");
  await sql(
    "update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX', timezone = 'America/Chicago' where id = $1",
    [company.id],
  );
  await unlockPosAddon(company.id);
  await sql("update companies set pos_terms_accepted_at = now() where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, sub: accountSub(account) };
}

function saleLine(partial: Partial<BinSaleLine> & Pick<BinSaleLine, "saleId" | "createdAt" | "qty">): BinSaleLine {
  return {
    status: "completed",
    revenueCents: 450,
    itemId: 1,
    itemName: "Breakfast Sandwich",
    sku: "SAN-001",
    unitCostCents: 140,
    lineTotalCents: 450,
    lineCogsCents: 140 * partial.qty,
    ...partial,
  };
}

const sandwich: BinCatalogItem = {
  id: 1,
  name: "Breakfast Sandwich",
  sku: "SAN-001",
  costCents: 140,
  active: true,
};

describe("Bin Chart calculation engine", () => {
  it("ceils average units with the safety buffer", () => {
    assert.equal(recommendedBinPar(4, 0), 4);
    assert.equal(recommendedBinPar(4, 10), 5);
    assert.equal(recommendedBinPar(3.2, 0), 4);
    assert.equal(recommendedBinPar(0, 25), 0);
    assert.equal(recommendedBinPar(4, 0), Math.ceil(4 * (1 + 0 / 100)));
  });

  it("measures over-prep against recommended par", () => {
    assert.equal(overPrepVariance(15, 4), 11);
    assert.equal(overPrepVariance(4, 4), 0);
    assert.equal(overPrepVariance(3, 4), -1);
  });

  it("converts completed sales into the company timezone hour slot", () => {
    const parts = zonedDateTimeParts("2026-12-15T11:00:00.000Z", "America/Chicago");
    assert.equal(parts.date, "2026-12-15");
    assert.equal(parts.hour, 5);
    assert.equal(parts.dayOfWeek, 2);
  });

  it("recommends a 5 AM sandwich bin of 4 from matching hourly sales", () => {
    const lines: BinSaleLine[] = [
      saleLine({ saleId: 1, createdAt: "2026-12-01T11:00:00.000Z", qty: 4 }),
      saleLine({ saleId: 2, createdAt: "2026-12-08T11:00:00.000Z", qty: 4 }),
      saleLine({ saleId: 3, createdAt: "2026-12-15T11:00:00.000Z", qty: 4 }),
      saleLine({ saleId: 4, createdAt: "2026-12-16T11:00:00.000Z", qty: 9, itemId: 1 }),
    ];
    const sales = zoneCompletedSales(lines, "America/Chicago");
    const tuesday = buildHourlyBinChart({
      items: [sandwich],
      sales,
      today: "2026-12-16",
      dayOfWeek: 2,
      lookbackDays: 28,
      safetyBufferPct: 0,
      openHour: 5,
      closeHour: 22,
    });
    const fiveAm = tuesday.items[0]?.hours.find((cell) => cell.hour === 5);
    assert.equal(tuesday.activeDayCount, 3);
    assert.equal(fiveAm?.avgUnits, 4);
    assert.equal(fiveAm?.recommendedPar, 4);
    assert.equal(tuesday.items[0]?.peakHour, 5);

    const buffered = buildHourlyBinChart({
      items: [sandwich],
      sales,
      today: "2026-12-16",
      dayOfWeek: 2,
      lookbackDays: 28,
      safetyBufferPct: 10,
      openHour: 5,
      closeHour: 22,
    });
    assert.equal(buffered.items[0]?.hours.find((cell) => cell.hour === 5)?.recommendedPar, 5);
  });

  it("ignores pending sales and closed-hour demand in the hourly matrix", () => {
    const sales = zoneCompletedSales(
      [
        saleLine({ saleId: 1, createdAt: "2026-12-15T11:00:00.000Z", qty: 4 }),
        { ...saleLine({ saleId: 2, createdAt: "2026-12-15T11:10:00.000Z", qty: 8 }), status: "pending" },
        saleLine({ saleId: 3, createdAt: "2026-12-15T09:00:00.000Z", qty: 6 }),
      ],
      "America/Chicago",
    );
    const chart = buildHourlyBinChart({
      items: [sandwich],
      sales,
      today: "2026-12-15",
      dayOfWeek: "all",
      lookbackDays: 14,
      openHour: 5,
      closeHour: 22,
    });
    assert.equal(chart.items[0]?.hours.find((cell) => cell.hour === 5)?.soldUnits, 4);
    assert.equal(chart.hours.includes(3), false);
  });
});

describe("Food cost variance vs profit", () => {
  it("adds waste cost to theoretical food cost and ranks waste dollars", () => {
    const sales = zoneCompletedSales(
      [
        saleLine({
          saleId: 10,
          createdAt: "2026-12-22T15:00:00.000Z",
          qty: 10,
          revenueCents: 4500,
          lineCogsCents: 1400,
          lineTotalCents: 4500,
        }),
      ],
      "America/Chicago",
    );
    const variance = computeFoodCostVariance({
      sales,
      logs: [
        {
          itemId: 1,
          itemName: "Breakfast Sandwich",
          sku: "SAN-001",
          logDate: "2026-12-22",
          hourOfDay: 5,
          recommendedPar: 4,
          preppedQty: 15,
          wasteQty: 6,
          unitCostCents: 140,
        },
        {
          itemId: 2,
          itemName: "Latte",
          logDate: "2026-12-22",
          hourOfDay: 8,
          recommendedPar: 8,
          preppedQty: 8,
          wasteQty: 1,
          unitCostCents: 140,
        },
      ],
      items: [sandwich, { id: 2, name: "Latte", sku: "COF-002", costCents: 140, active: true }],
      period: "today",
      today: "2026-12-22",
    });
    assert.equal(variance.posRevenueCents, 4500);
    assert.equal(variance.theoreticalFoodCostCents, 1400);
    assert.equal(variance.wasteUnits, 7);
    assert.equal(variance.wasteCostCents, 980);
    assert.equal(variance.actualFoodCostCents, 2380);
    assert.equal(variance.theoreticalFoodCostPct, foodCostPercent(1400, 4500));
    assert.equal(variance.actualFoodCostPct, foodCostPercent(2380, 4500));
    assert.equal(variance.foodCostVarianceCents, 980);
    assert.equal(variance.foodCostVariancePts, Math.round((variance.actualFoodCostPct - variance.theoreticalFoodCostPct) * 10) / 10);
    assert.equal(variance.overPrepQty, 11);
    assert.equal(variance.overPrepCostCents, 11 * 140);
    assert.equal(variance.grossProfitBeforeWasteCents, 3100);
    assert.equal(variance.netProfitAfterWasteCents, 2120);
    assert.equal(variance.topWasteItems[0]?.name, "Breakfast Sandwich");
    assert.equal(variance.topWasteItems[0]?.wasteCostCents, wasteCostCents(6, 140));
  });
});

describe("Bin Charts POS APIs", () => {
  it("keeps Bin Chart routes manager-only and tenant scoped", () => {
    const files = [
      "src/app/api/pos/bin-charts/route.ts",
      "src/app/api/pos/bin-charts/settings/route.ts",
      "src/app/api/pos/bin-charts/logs/route.ts",
      "src/app/api/pos/bin-charts/logs/[id]/route.ts",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      assert.match(text, /requirePosManager/);
      assert.match(text, /requirePosAddon/);
    }
    const desk = readFileSync("src/components/PosDesk.tsx", "utf8");
    assert.match(desk, /bins: "Bin Charts"/);
    assert.match(desk, /item === "bins"/);
    const migration = readFileSync("migrations/035_pos_bin_charts.sql", "utf8");
    assert.match(migration, /pos_bin_settings/);
    assert.match(migration, /pos_bin_prep_logs/);
    assert.match(migration, /bin_charts_enabled boolean not null default false/);
  });

  it("lets a manager opt in, build hourly pars from POS sales, and log waste against profit", async () => {
    const owner = await paidCompany("bin-charts");
    await seedSamplePosItems(owner.companyId);
    const sandwichItem = await upsertPosItem(owner.companyId, {
      sku: "SAN-001",
      name: "Breakfast Sandwich",
      category: "Breakfast",
      salePriceCents: 450,
      costCents: 140,
      stockQty: 80,
      parLevel: 12,
      reorderPoint: 4,
      supplierName: "Basin Bakery",
    });

    const disabled = await getBinCharts(
      new Request("http://127.0.0.1/api/pos/bin-charts", { headers: { cookie: owner.cookie } }),
    );
    assert.equal(disabled.status, 200);
    const disabledBody = (await disabled.json()) as { settings: { enabled: boolean }; chart: unknown };
    assert.equal(disabledBody.settings.enabled, false);
    assert.equal(disabledBody.chart, null);

    const enabled = await putBinSettings(
      new Request("http://127.0.0.1/api/pos/bin-charts/settings", {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: owner.cookie },
        body: JSON.stringify({ binChartsEnabled: true, lookbackDays: 28, safetyBufferPct: 0, openHour: 5, closeHour: 22 }),
      }),
    );
    assert.equal(enabled.status, 200);
    assert.equal((await readBinSettings(owner.companyId)).enabled, true);

    const saleA = await createPosSale({
      companyId: owner.companyId,
      cashierSub: owner.sub,
      paymentMethod: "cash",
      status: "completed",
      lines: [{ itemId: sandwichItem.id, qty: 4 }],
    });
    const saleB = await createPosSale({
      companyId: owner.companyId,
      cashierSub: owner.sub,
      paymentMethod: "cash",
      status: "completed",
      lines: [{ itemId: sandwichItem.id, qty: 4 }],
    });
    await sql("update pos_sales set created_at = $2 where company_id = $1 and id = $3", [
      owner.companyId,
      "2026-12-15T11:00:00.000Z",
      saleA.id,
    ]);
    await sql("update pos_sales set created_at = $2 where company_id = $1 and id = $3", [
      owner.companyId,
      "2026-12-08T11:00:00.000Z",
      saleB.id,
    ]);

    const charts = await getBinCharts(
      new Request("http://127.0.0.1/api/pos/bin-charts?dayOfWeek=2&lookbackDays=28&period=28d", {
        headers: { cookie: owner.cookie },
      }),
    );
    assert.equal(charts.status, 200);
    const chartBody = (await charts.json()) as {
      chart: { items: Array<{ itemId: number; hours: Array<{ hour: number; recommendedPar: number }> }> };
    };
    const sandwichRow = chartBody.chart.items.find((item) => item.itemId === sandwichItem.id);
    assert.equal(sandwichRow?.hours.find((cell) => cell.hour === 5)?.recommendedPar, 4);

    const logged = await postBinLog(
      new Request("http://127.0.0.1/api/pos/bin-charts/logs", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: owner.cookie },
        body: JSON.stringify({
          itemId: sandwichItem.id,
          logDate: "2026-12-15",
          hourOfDay: 5,
          preppedQty: 15,
          wasteQty: 11,
          notes: "Over-prepped the 5 AM bin",
        }),
      }),
    );
    assert.equal(logged.status, 200);
    const logBody = (await logged.json()) as { log: { id: number; recommendedPar: number; unitCostCents: number } };
    assert.equal(logBody.log.recommendedPar, 4);
    assert.equal(logBody.log.unitCostCents, 140);

    const payload = await loadBinChartsPayload(owner.companyId, { period: "28d", dayOfWeek: "2" });
    assert.equal(payload.variance?.wasteCostCents, 11 * 140);
    assert.equal(payload.variance?.topWasteItems[0]?.itemId, sandwichItem.id);
    assert.ok((payload.variance?.overPrepQty ?? 0) >= 11);
    assert.ok((payload.variance?.netProfitAfterWasteCents ?? 0) < (payload.variance?.grossProfitBeforeWasteCents ?? 0));

    const removed = await deleteBinLog(
      new Request(`http://127.0.0.1/api/pos/bin-charts/logs/${logBody.log.id}`, {
        method: "DELETE",
        headers: { cookie: owner.cookie },
      }),
      { params: Promise.resolve({ id: String(logBody.log.id) }) },
    );
    assert.equal(removed.status, 200);

    await saveBinSettings(owner.companyId, { enabled: false });
    await assert.rejects(
      () =>
        createBinPrepLog({
          companyId: owner.companyId,
          createdBy: owner.sub,
          itemId: sandwichItem.id,
          logDate: "2026-12-15",
          hourOfDay: 5,
          preppedQty: 4,
          wasteQty: 0,
        }),
      /Enable Bin Charts/,
    );
  });
});
