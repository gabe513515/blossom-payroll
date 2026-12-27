import { requireViewer, viewerJson } from "@/lib/access";
import { recordTermsConsent, requireTermsAccepted, TERMS_VERSION, termsConsentForEmail } from "@/lib/consent";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson(await termsConsentForEmail(viewer.email));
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
    return viewerJson({ ok: true, termsVersion: TERMS_VERSION });
  } catch (error) {
    return jsonError(error);
  }
}
