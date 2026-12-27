import { requireCompany, requireViewer, runsPayroll, viewerJson } from "@/lib/access";
import { recordTermsConsent, requireTermsAccepted } from "@/lib/consent";
import { companyLegalAcceptance, legalAcceptanceForEmail } from "@/lib/legal-acceptance";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const own = await legalAcceptanceForEmail(viewer.email);
    const url = new URL(request.url);
    if (url.searchParams.get("company") === "1") {
      const company = await requireCompany(request);
      if (company instanceof Response) return company;
      if (!runsPayroll(company.role) && company.role !== "admin") {
        return Response.json({ error: "Company admins and payroll specialists only." }, { status: 403 });
      }
      return viewerJson({
        ...own,
        company: await companyLegalAcceptance(company.companyId),
      });
    }
    return viewerJson(own);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    requireTermsAccepted(body.termsAccepted);
    const accountId = viewer.sub.startsWith("password:") ? Number(viewer.sub.slice("password:".length)) : null;
    await recordTermsConsent({
      accountId,
      email: viewer.email,
      userId: viewer.sub,
      userAgent: request.headers.get("user-agent") ?? "",
    });
    return viewerJson({ ok: true, ...(await legalAcceptanceForEmail(viewer.email)) });
  } catch (error) {
    return jsonError(error);
  }
}
