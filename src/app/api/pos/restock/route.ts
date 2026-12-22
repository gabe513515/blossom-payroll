import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { restockSheetCsv } from "@/lib/pos-math";
import { dailyRestockSheet, listOpenRestockOrders, markRestockOrdered, receiveRestock } from "@/lib/pos";
import { asRecord, HttpError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const sheet = await dailyRestockSheet(viewer.companyId);
    if (new URL(request.url).searchParams.get("export") === "csv") {
      return new Response(restockSheetCsv(sheet), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-daily-restock.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }
    return viewerJson({
      sheet,
      orders: await listOpenRestockOrders(viewer.companyId),
    });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    if (body.action === "receive") {
      await receiveRestock(viewer.companyId, requiredId(body.orderId, "Restock order"));
      return viewerJson({ ok: true, sheet: await dailyRestockSheet(viewer.companyId), orders: await listOpenRestockOrders(viewer.companyId) });
    }
    if (body.action === "order") {
      await markRestockOrdered(
        viewer.companyId,
        requiredId(body.itemId, "Item"),
        body.qty != null ? Number(body.qty) : undefined,
      );
      return viewerJson({ ok: true, sheet: await dailyRestockSheet(viewer.companyId), orders: await listOpenRestockOrders(viewer.companyId) });
    }
    throw new HttpError(400, "Choose Mark Ordered or Receive Stock.");
  });
}
