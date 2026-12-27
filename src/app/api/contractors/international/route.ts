import { requireManager } from "@/lib/access";
import {
  createInternationalContractor,
  DEFAULT_FX_TO_USD,
  listInternationalContractors,
  listInternationalInvoices,
  SUPPORTED_CURRENCIES,
} from "@/lib/international-contractors";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const [contractors, invoiceData] = await Promise.all([
      listInternationalContractors(manager.companyId),
      listInternationalInvoices(manager.companyId),
    ]);
    return Response.json({
      contractors,
      invoices: invoiceData.invoices,
      ledgerSummary: invoiceData.ledgerSummary,
      supportedCurrencies: SUPPORTED_CURRENCIES,
      defaultFxToUsd: DEFAULT_FX_TO_USD,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const contractor = await createInternationalContractor(manager.companyId, body, {
      sub: manager.sub,
      email: manager.email,
    });
    return Response.json({ contractor }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
