import { requireManager, viewerJson } from "@/lib/access";
import { CHECK_SETUP_NOTE, isCheckConfigured, onboardCompanyWithCheck } from "@/lib/check-payroll";
import { asRecord, jsonError, optionalString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    if (!isCheckConfigured()) {
      return viewerJson({ error: CHECK_SETUP_NOTE, code: "check_not_configured", configured: false }, 503);
    }
    const raw = await request.text();
    const body = raw.trim() ? asRecord(JSON.parse(raw)) : {};
    const result = await onboardCompanyWithCheck({
      companyId: manager.companyId,
      signerName: optionalString(body.signerName, "Signer name", 120) || manager.name || "",
      signerEmail: optionalString(body.signerEmail, "Signer email", 200) || manager.email || "",
      signerTitle: optionalString(body.signerTitle, "Signer title", 80) || "Owner",
    });
    return viewerJson({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
