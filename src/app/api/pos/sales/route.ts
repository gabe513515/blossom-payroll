import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { createPosSale, listPosSales } from "@/lib/pos";
import { asRecord, HttpError, optionalString, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

function cartLines(value: unknown): Array<{ itemId: number; qty: number }> {
  if (!Array.isArray(value) || value.length === 0) throw new HttpError(400, "Add at least one item to the cart.");
  return value.map((line, index) => {
    if (!line || typeof line !== "object") throw new HttpError(400, `Cart line ${index + 1} is invalid.`);
    const row = line as { itemId?: unknown; qty?: unknown };
    const itemId = Number(row.itemId);
    const qty = Number(row.qty);
    if (!Number.isInteger(itemId) || itemId <= 0) throw new HttpError(400, "Each cart line needs an item.");
    if (!Number.isInteger(qty) || qty <= 0) throw new HttpError(400, "Each cart line needs a quantity.");
    return { itemId, qty };
  });
}

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    return viewerJson({ sales: await listPosSales(viewer.companyId, 50) });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    const sale = await createPosSale({
      companyId: viewer.companyId,
      cashierSub: viewer.sub,
      paymentMethod: "cash",
      status: "completed",
      lines: cartLines(body.lines),
      discountCents: body.discountCents != null ? Math.round(requiredNumber(body.discountCents, "Discount")) : 0,
      discountPercent: body.discountPercent != null ? requiredNumber(body.discountPercent, "Discount percent") : 0,
      tipCents: body.tipCents != null ? Math.round(requiredNumber(body.tipCents, "Tip")) : 0,
      customerEmail: optionalString(body.customerEmail, "Customer email", 120),
      notes: optionalString(body.notes, "Notes", 240),
      orderType: body.orderType,
      cashierEmployeeId: viewer.employeeId,
    });
    return viewerJson({ sale });
  });
}
