import { createHash } from "node:crypto";
import { appOrigin, googleConfigured, randomToken } from "./session";

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_CERTS = "https://www.googleapis.com/oauth2/v3/certs";

type GoogleCert = { kid: string; n: string; e: string; kty: string; alg?: string };

type IdClaims = {
  iss?: string;
  aud?: string;
  exp?: number;
  nonce?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
};

const certCache = globalThis as unknown as { googleCerts?: { fetchedAt: number; keys: GoogleCert[] } };

export function googleRedirectUri(request: Request): string {
  return `${appOrigin(request)}/api/auth/google/callback`;
}

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomToken();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function googleAuthorizeUrl(request: Request, input: { state: string; nonce: string; challenge: string }): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const url = new URL(GOOGLE_AUTH);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", googleRedirectUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCode(
  request: Request,
  code: string,
  verifier: string,
): Promise<{ idToken: string }> {
  if (!googleConfigured()) throw new Error("Google sign-in is not configured.");
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    code,
    code_verifier: verifier,
    grant_type: "authorization_code",
    redirect_uri: googleRedirectUri(request),
  });
  const response = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!response.ok || !data.id_token) throw new Error("Google did not return a sign-in token.");
  return { idToken: data.id_token };
}

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

async function googleKeys(): Promise<GoogleCert[]> {
  if (certCache.googleCerts && Date.now() - certCache.googleCerts.fetchedAt < 60 * 60 * 1000) {
    return certCache.googleCerts.keys;
  }
  const response = await fetch(GOOGLE_CERTS);
  if (!response.ok) throw new Error("Could not load Google signing keys.");
  const data = (await response.json()) as { keys?: GoogleCert[] };
  const keys = data.keys ?? [];
  certCache.googleCerts = { fetchedAt: Date.now(), keys };
  return keys;
}

export async function verifyGoogleIdToken(
  idToken: string,
  nonce: string,
): Promise<{ sub: string; email: string; name: string }> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Google sign-in token is invalid.");
  const header = decodePart(parts[0]) as { kid?: string; alg?: string };
  const claims = decodePart(parts[1]) as IdClaims;
  if (header.alg !== "RS256" || !header.kid) throw new Error("Google sign-in token is invalid.");
  const key = (await googleKeys()).find((item) => item.kid === header.kid);
  if (!key) throw new Error("Google sign-in token could not be verified.");
  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    { kty: key.kty, n: key.n, e: key.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    Buffer.from(parts[2], "base64url"),
    Buffer.from(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw new Error("Google sign-in token could not be verified.");
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const issuerOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issuerOk || claims.aud !== clientId) throw new Error("Google sign-in token was issued for another app.");
  if (!claims.exp || claims.exp * 1000 <= Date.now()) throw new Error("Google sign-in token expired.");
  if (!claims.nonce || claims.nonce !== nonce) throw new Error("Google sign-in could not be verified.");
  const emailVerified = claims.email_verified === true || claims.email_verified === "true";
  const email = claims.email?.trim().toLowerCase() ?? "";
  if (!claims.sub || !email || !emailVerified) throw new Error("Google did not confirm a verified email.");
  return { sub: claims.sub, email, name: claims.name?.trim() || email };
}
