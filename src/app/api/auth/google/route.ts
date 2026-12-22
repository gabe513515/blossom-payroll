import { createPkce, googleAuthorizeUrl } from "@/lib/google";
import { appOrigin, createOauthCookie, googleConfigured, randomToken, redirectWithCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const signIn = new URL("/signin", appOrigin(request));
  if (!googleConfigured()) {
    signIn.searchParams.set("error", "not_configured");
    return redirectWithCookies(signIn, []);
  }
  const state = randomToken();
  const nonce = randomToken();
  const pkce = createPkce();
  return redirectWithCookies(googleAuthorizeUrl(request, { state, nonce, challenge: pkce.challenge }), [
    await createOauthCookie(request, { state, nonce, verifier: pkce.verifier }),
  ]);
}
