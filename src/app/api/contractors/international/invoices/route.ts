import { requireManager } from "@/lib/access";
import {
  createInternationalInvoice,
  listInternationalInvoices,
  updateInternationalInvoiceStatus,
} from "@/lib/international-contractors";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const id = await createInternationalInvoice(manager.companyId, body, {
      sub: manager.sub,
      email: manager.email,
    });
    const invoiceData = await listInternationalInvoices(manager.companyId);
    return Response.json({ id, ...invoiceData }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const invoiceId = requiredId(body.invoiceId, "Invoice");
    const status = String(body.status ?? "");
    if (status !== "approved" && status !== "paid" && status !== "rejected") {
      throw new HttpError(400, "Status must be approved, paid, or rejected.");
    }
    await updateInternationalInvoiceStatus(manager.companyId, invoiceId, status, {
      sub: manager.sub,
      email: manager.email,
    });
    const invoiceData = await listInternationalInvoices(manager.companyId);
    return Response.json(invoiceData);
  } catch (error) {
    return jsonError(error);
  }
}
