import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

export const SESSION_COOKIE = "blossom_session";
export const OAUTH_COOKIE = "blossom_oauth";
export const PENDING_2FA_COOKIE = "blossom_2fa";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const OAUTH_TTL_SECONDS = 60 * 10;
const PENDING_TTL_SECONDS = 60 * 10;

export type SessionUser = {
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
  exp: number;
  sid?: string;
};

type OauthState = {
  state: string;
  nonce: string;
  verifier: string;
  exp: number;
};

type PendingTwoFactor = {
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
  challengeId: string;
  exp: number;
};

const cache = globalThis as unknown as { blossomSessionSecret?: string };

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function appOrigin(request: Request): string {
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") !== "") {
    return "https://blossompayroll.com";
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto = request.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return new URL(request.url).origin;
}

export function cookieSecure(request: Request): boolean {
  return appOrigin(request).startsWith("https://") || process.env.NODE_ENV === "production";
}

function sessionSecret(): string {
  if (cache.blossomSessionSecret) return cache.blossomSessionSecret;
  const configured = process.env.SESSION_SECRET?.trim() ?? "";
  if (configured) {
    cache.blossomSessionSecret = configured;
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is required in production.");
  }
  cache.blossomSessionSecret = "blossom-local-dev-session-secret";
  return cache.blossomSessionSecret;
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decode<T>(value: string): T | null {
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function seal(value: unknown): string {
  const payload = encode(value);
  return `${payload}.${sign(payload)}`;
}

function unseal<T>(token: string | undefined): T | null {
  if (!token) return null;
  const split = token.lastIndexOf(".");
  if (split <= 0) return null;
  const payload = token.slice(0, split);
  const signature = token.slice(split + 1);
  const expected = sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return decode<T>(payload);
}

export function sealToken(value: unknown): string {
  return seal(value);
}

export function unsealToken<T>(token: string | undefined): T | null {
  return unseal<T>(token);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

export function cookieHeader(
  request: Request,
  name: string,
  value: string,
  maxAge: number,
): string {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (cookieSecure(request)) parts.push("Secure");
  return parts.join("; ");
}

export function clearCookieHeader(request: Request, name: string): string {
  return cookieHeader(request, name, "", 0);
}

export async function createSessionCookie(request: Request, user: Omit<SessionUser, "exp" | "sid">): Promise<string> {
  const sid = randomToken();
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  let sessionVersion = 1;
  if (user.sub.startsWith("password:")) {
    const accountId = Number(user.sub.slice("password:".length));
    if (Number.isFinite(accountId)) {
      const versions = await sql<{ session_version: number | string }>(
        "select session_version from password_accounts where id = $1",
        [accountId],
      );
      sessionVersion = Number(versions[0]?.session_version ?? 1);
    }
  }
  await sql(
    `insert into auth_sessions (id, sub, email, expires_at, last_seen_at, idle_timeout_minutes, session_version)
     values ($1, $2, $3, $4, $5, 30, $6)`,
    [sid, user.sub, user.email, new Date(exp * 1000).toISOString(), new Date().toISOString(), sessionVersion],
  );
  const session: SessionUser = { ...user, sid, exp };
  return cookieHeader(request, SESSION_COOKIE, seal(session), SESSION_TTL_SECONDS);
}

export async function resealSessionCookie(
  request: Request,
  session: SessionUser,
  updates: Partial<Pick<SessionUser, "emailVerified" | "name" | "email">>,
): Promise<string> {
  const next: SessionUser = { ...session, ...updates };
  const maxAge = Math.max(0, next.exp - Math.floor(Date.now() / 1000));
  return cookieHeader(request, SESSION_COOKIE, seal(next), maxAge || SESSION_TTL_SECONDS);
}

export async function readSession(request: Request): Promise<SessionUser | null> {
  const session = unseal<SessionUser>(readCookie(request, SESSION_COOKIE));
  if (!session?.sub || !session.email || session.exp * 1000 <= Date.now()) return null;
  if (session.sid) {
    const rows = await sql<{
      id: string;
      revoked_at: string | null;
      expires_at: string;
      last_seen_at: string | null;
      idle_timeout_minutes: number | string | null;
      session_version: number | string | null;
    }>(
      "select id, revoked_at::text as revoked_at, expires_at::text as expires_at, last_seen_at::text as last_seen_at, idle_timeout_minutes, session_version from auth_sessions where id = $1 and sub = $2",
      [session.sid, session.sub],
    );
    const row = rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
    if (session.sub.startsWith("password:")) {
      const accountId = Number(session.sub.slice("password:".length));
      if (Number.isFinite(accountId)) {
        const versions = await sql<{ session_version: number | string }>(
          "select session_version from password_accounts where id = $1",
          [accountId],
        );
        if (Number(versions[0]?.session_version ?? 1) !== Number(row.session_version ?? 1)) {
          await sql("update auth_sessions set revoked_at = now() where id = $1", [session.sid]);
          return null;
        }
      }
    }
    const idleMinutes = Number(row.idle_timeout_minutes ?? 30) || 30;
    if (idleMinutes > 0 && row.last_seen_at) {
      const idleMs = Date.now() - new Date(row.last_seen_at).getTime();
      if (idleMs > idleMinutes * 60 * 1000) {
        await sql("update auth_sessions set revoked_at = now() where id = $1", [session.sid]);
        return null;
      }
    }
    await sql("update auth_sessions set last_seen_at = $1 where id = $2", [new Date().toISOString(), session.sid]).catch(() => undefined);
  }
  return { ...session, emailVerified: session.emailVerified !== false };
}

export async function revokeSession(request: Request): Promise<void> {
  const session = unseal<SessionUser>(readCookie(request, SESSION_COOKIE));
  if (session?.sid) {
    await sql("update auth_sessions set revoked_at = now() where id = $1", [session.sid]);
  }
}

export async function revokeSessionsForSub(sub: string): Promise<void> {
  if (!sub) return;
  await sql("update auth_sessions set revoked_at = now() where sub = $1 and revoked_at is null", [sub]);
}

export async function revokeSessionsForEmail(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  await sql("update auth_sessions set revoked_at = now() where lower(email) = $1 and revoked_at is null", [normalized]);
}

export async function createPendingTwoFactorCookie(
  request: Request,
  pending: Omit<PendingTwoFactor, "exp">,
): Promise<string> {
  const payload: PendingTwoFactor = { ...pending, exp: Math.floor(Date.now() / 1000) + PENDING_TTL_SECONDS };
  return cookieHeader(request, PENDING_2FA_COOKIE, seal(payload), PENDING_TTL_SECONDS);
}

export function readPendingTwoFactor(request: Request): PendingTwoFactor | null {
  const pending = unseal<PendingTwoFactor>(readCookie(request, PENDING_2FA_COOKIE));
  if (!pending?.sub || !pending.challengeId || pending.exp * 1000 <= Date.now()) return null;
  return pending;
}

export async function createOauthCookie(
  request: Request,
  state: Omit<OauthState, "exp">,
): Promise<string> {
  const payload: OauthState = { ...state, exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SECONDS };
  return cookieHeader(request, OAUTH_COOKIE, seal(payload), OAUTH_TTL_SECONDS);
}

export async function readOauthState(request: Request): Promise<OauthState | null> {
  const state = unseal<OauthState>(readCookie(request, OAUTH_COOKIE));
  if (!state?.state || !state.nonce || !state.verifier || state.exp * 1000 <= Date.now()) return null;
  return state;
}

export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export function redirectWithCookies(location: string | URL, cookies: string[]): Response {
  const headers = new Headers({
    location: String(location),
    "cache-control": "private, no-store",
  });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

export function hashToken(token: string): string {
  return createHmac("sha256", sessionSecret()).update(token).digest("base64url");
}
