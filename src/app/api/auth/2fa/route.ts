import { passwordAccountForSub } from "@/lib/accounts";
import { requireViewer, viewerJson } from "@/lib/access";
import {
  beginTotpEnrollment,
  confirmTotpEnrollment,
  disableTwoFactor,
  enableEmailTwoFactor,
  twoFactorState,
} from "@/lib/two-factor";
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
      await disableTwoFactor(account.id);
      return viewerJson({ ok: true });
    }
    throw new HttpError(400, "Choose a two-factor action.");
  } catch (error) {
    return jsonError(error);
  }
}
