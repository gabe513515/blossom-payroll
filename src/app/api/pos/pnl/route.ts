import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { aggregatePosPnl, dailyRevenueProfit, pnlCsv, rankItemSales } from "@/lib/pos-math";
import { listPosSalesInRange, payrollLaborCostCents, salesToPnlRecords } from "@/lib/pos";
import { parsePosPeriod, posPeriodRange } from "@/lib/pos-period";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const url = new URL(request.url);
    const period = parsePosPeriod(url.searchParams.get("period"));
    const range = posPeriodRange(period);
    const sales = await listPosSalesInRange(viewer.companyId, range.startDate, range.endDate);
    const labor = await payrollLaborCostCents(viewer.companyId, range.startDate, range.endDate);
    const summary = aggregatePosPnl(salesToPnlRecords(sales), labor);
    const lines = sales.flatMap((sale) =>
      sale.items.map((item) => ({
        itemId: item.itemId,
        name: item.itemName,
        sku: item.sku,
        qty: item.qty,
        lineTotalCents: item.lineTotalCents,
        lineCogsCents: item.lineCogsCents,
        saleStatus: sale.status,
      })),
    );
    const ranked = rankItemSales(lines);
    if (url.searchParams.get("export") === "csv") {
      return new Response(pnlCsv(summary, range.label), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-pos-pnl.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    return viewerJson({
      period,
      label: range.label,
      summary,
      daily: dailyRevenueProfit(salesToPnlRecords(sales)),
      ...ranked,
    });
  });
}
