import { viewerJson } from "@/lib/access";
import { posApi, requirePosManager, requirePosRegister, requirePosAddon } from "@/lib/pos-access";
import { archivePosItem, listPosItems, seedSamplePosItems, upsertPosItem } from "@/lib/pos";
import { asRecord, HttpError, optionalString, requiredId, requiredNumber, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

function centsFromBody(body: Record<string, unknown>, centsKey: string, dollarsKey: string, label: string): number {
  if (body[centsKey] != null) return Math.round(requiredNumber(body[centsKey], label));
  if (body[dollarsKey] != null) return Math.round(requiredNumber(body[dollarsKey], label) * 100);
  throw new HttpError(400, `${label} is required.`);
}

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const includeInactive = new URL(request.url).searchParams.get("all") === "1";
    return viewerJson({ items: await listPosItems(viewer.companyId, includeInactive) });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    if (body.seed === true) {
      return viewerJson({ items: await seedSamplePosItems(viewer.companyId) });
    }
    const item = await upsertPosItem(viewer.companyId, {
      id: body.id ? requiredId(body.id, "Item") : undefined,
      sku: optionalString(body.sku, "SKU", 40),
      name: requiredString(body.name, "Name", 80),
      category: optionalString(body.category, "Category", 40) || "General",
      salePriceCents: centsFromBody(body, "salePriceCents", "salePrice", "Sale price"),
      costCents: body.costCents != null || body.cost != null ? centsFromBody(body, "costCents", "cost", "Cost") : 0,
      stockQty: Math.round(requiredNumber(body.stockQty ?? 0, "Stock")),
      parLevel: Math.round(requiredNumber(body.parLevel ?? 0, "Par level")),
      reorderPoint: Math.round(requiredNumber(body.reorderPoint ?? 0, "Reorder point")),
      supplierName: optionalString(body.supplierName, "Supplier", 80),
      active: body.active !== false,
    });
    return viewerJson({ item });
  });
}

export async function PATCH(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const id = requiredId(body.id, "Item");
    if (body.archive === true) {
      await archivePosItem(viewer.companyId, id);
      return viewerJson({ ok: true });
    }
    const item = await upsertPosItem(viewer.companyId, {
      id,
      sku: optionalString(body.sku, "SKU", 40),
      name: requiredString(body.name, "Name", 80),
      category: optionalString(body.category, "Category", 40) || "General",
      salePriceCents: centsFromBody(body, "salePriceCents", "salePrice", "Sale price"),
      costCents: body.costCents != null || body.cost != null ? centsFromBody(body, "costCents", "cost", "Cost") : 0,
      stockQty: Math.round(requiredNumber(body.stockQty ?? 0, "Stock")),
      parLevel: Math.round(requiredNumber(body.parLevel ?? 0, "Par level")),
      reorderPoint: Math.round(requiredNumber(body.reorderPoint ?? 0, "Reorder point")),
      supplierName: optionalString(body.supplierName, "Supplier", 80),
      active: body.active !== false,
    });
    return viewerJson({ item });
  });
}
