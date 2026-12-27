import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { recordTermsConsent, TERMS_VERSION } from "@/lib/consent";
import { exchangeGoogleCode, verifyGoogleIdToken } from "@/lib/google";
import {
  appOrigin,
  clearCookieHeader,
  createSessionCookie,
  googleConfigured,
  readOauthState,
  redirectWithCookies,
} from "@/lib/session";
import { signedInHomePath } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

function fail(request: Request, error: string): Response {
  const signIn = new URL("/signin", appOrigin(request));
  signIn.searchParams.set("error", error);
  return redirectWithCookies(signIn, [clearCookieHeader(request, "blossom_oauth")]);
}

export async function GET(request: Request) {
  if (!googleConfigured()) return fail(request, "not_configured");
  const url = new URL(request.url);
  if (url.searchParams.get("error")) return fail(request, "denied");
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const saved = await readOauthState(request);
  if (!code || !state || !saved || saved.state !== state) return fail(request, "state");
  try {
    const tokens = await exchangeGoogleCode(request, code, saved.verifier);
    const profile = await verifyGoogleIdToken(tokens.idToken, saved.nonce);
    await discardUnconfirmedPasswordAccounts(profile.email);
    const cookie = request.headers.get("cookie") ?? "";
    if (cookie.includes(`blossom_terms=${TERMS_VERSION}`)) {
      await recordTermsConsent({
        email: profile.email,
        userId: `google:${profile.sub}`,
        userAgent: request.headers.get("user-agent") ?? "",
      });
    }
    return redirectWithCookies(new URL(signedInHomePath(profile.email, true), appOrigin(request)), [
      await createSessionCookie(request, {
        sub: `google:${profile.sub}`,
        email: profile.email,
        name: profile.name,
        emailVerified: true,
      }),
      clearCookieHeader(request, "blossom_oauth"),
    ]);
  } catch {
    return fail(request, "google");
  }
}
