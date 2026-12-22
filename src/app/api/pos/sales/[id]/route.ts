import { viewerJson } from "@/lib/access";
import { stripeClient } from "@/lib/billing";
import { posApi, requirePosAddon, requirePosRegister } from "@/lib/pos-access";
import { readPosCompany } from "@/lib/pos-billing";
import { getPosSale, refundOrVoidSale } from "@/lib/pos";
import { sendMail } from "@/lib/mail";
import { asRecord, HttpError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return posApi(async () => {
    const viewer = await requirePosRegister(request);
    await requirePosAddon(viewer.companyId);
    const { id } = await context.params;
    const saleId = requiredId(id, "Sale");
    const body = asRecord(await request.json());
    const action = body.action;
    if (action === "email") {
      const sale = await getPosSale(viewer.companyId, saleId);
      const to = String(body.email || sale.customerEmail || "").trim();
      if (!to) throw new HttpError(400, "Enter a customer email to send the receipt.");
      const lines = sale.items.map((item) => `${item.qty} × ${item.itemName}  $${(item.lineTotalCents / 100).toFixed(2)}`).join("\n");
      const result = await sendMail({
        to,
        subject: `Receipt ${sale.receiptNumber} from ${viewer.companyName}`,
        text: `${viewer.companyName}\nReceipt ${sale.receiptNumber}\n\n${lines}\n\nSubtotal $${(sale.subtotalCents / 100).toFixed(2)}\nDiscount $${(sale.discountCents / 100).toFixed(2)}\nTax $${(sale.taxCents / 100).toFixed(2)}\nTip $${(sale.tipCents / 100).toFixed(2)}\nTotal $${(sale.totalCents / 100).toFixed(2)}\nPaid by ${sale.paymentMethod}.`,
      });
      return viewerJson({ ok: true, mail: result.status });
    }
    if (action !== "refund" && action !== "void") {
      throw new HttpError(400, "Choose refund, void, or email.");
    }
    const sale = await getPosSale(viewer.companyId, saleId);
    if (action === "refund" && sale.paymentMethod === "card") {
      if (!sale.stripePaymentIntentId) {
        throw new HttpError(400, "This card sale is missing a Stripe payment, so it cannot be marked refunded.");
      }
      const company = await readPosCompany(viewer.companyId);
      const stripe = stripeClient();
      if (!stripe || !company.posStripeAccountId) {
        throw new HttpError(503, "Card refunds need Stripe to confirm the refund first. Please call 432-994-5563.");
      }
      const refund = await stripe.refunds.create(
        { payment_intent: sale.stripePaymentIntentId },
        { stripeAccount: company.posStripeAccountId },
      );
      if (refund.status !== "succeeded" && refund.status !== "pending") {
        throw new HttpError(502, "Stripe did not confirm the refund. This sale was not marked refunded.");
      }
    }
    const updated = await refundOrVoidSale({
      companyId: viewer.companyId,
      saleId,
      status: action === "refund" ? "refunded" : "voided",
      restoreInventory: body.restoreInventory !== false,
    });
    return viewerJson({ sale: updated });
  });
}
