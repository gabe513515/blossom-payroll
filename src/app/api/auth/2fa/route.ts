import { passwordAccountForSub } from "@/lib/accounts";
import { requireViewer, viewerJson } from "@/lib/access";
import {
  beginTotpEnrollment,
  confirmTotpEnrollment,
  disableTwoFactor,
  enableEmailTwoFactor,
  twoFactorState,
} from "@/lib/two-factor";
import { requireStepUp } from "@/lib/step-up";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const account = await passwordAccountForSub(viewer.sub);
    if (!account) return viewerJson({ totpEnabled: false, emailEnabled: false, passwordAccount: false });
    return viewerJson({ ...(await twoFactorState(account.id)), passwordAccount: true });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!(await rateLimit(clientKey(request, "2fa"), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many two-factor attempts. Try again later.");
    }
    if (!(await rateLimit(accountKey("2fa", viewer.email), 10, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many two-factor attempts. Try again later.");
    }
    const account = await passwordAccountForSub(viewer.sub);
    if (!account) throw new HttpError(400, "Two-factor authentication is available for email and password accounts.");
    const body = asRecord(await request.json());
    const action = typeof body.action === "string" ? body.action : "";
    if (action === "begin-totp") {
      return viewerJson(await beginTotpEnrollment(account.id, account.email));
    }
    if (action === "confirm-totp") {
      const codes = await confirmTotpEnrollment(account.id, typeof body.code === "string" ? body.code : "");
      return viewerJson({ ok: true, backupCodes: codes });
    }
    if (action === "enable-email") {
      await enableEmailTwoFactor(account.id);
      return viewerJson({ ok: true });
    }
    if (action === "disable") {
      await requireStepUp(request);
      await disableTwoFactor(account.id);
      return viewerJson({ ok: true });
    }
    throw new HttpError(400, "Choose a two-factor action.");
  } catch (error) {
    return jsonError(error);
  }
}
