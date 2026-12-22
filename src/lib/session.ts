import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

export const SESSION_COOKIE = "blossom_session";
export const OAUTH_COOKIE = "blossom_oauth";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const OAUTH_TTL_SECONDS = 60 * 10;

export type SessionUser = {
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
  exp: number;
};

type OauthState = {
  state: string;
  nonce: string;
  verifier: string;
  exp: number;
};

const cache = globalThis as unknown as { blossomSessionSecret?: Promise<string> };

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function appOrigin(request: Request): string {
  if ((process.env.CURSOR_APP_ID?.trim() ?? "") !== "") {
    return "https://blossom-payroll.apps.grok.bot";
  }
  return new URL(request.url).origin;
}

export function cookieSecure(request: Request): boolean {
  return appOrigin(request).startsWith("https://") || process.env.NODE_ENV === "production";
}

async function sessionSecret(): Promise<string> {
  cache.blossomSessionSecret ??= loadSessionSecret().catch((error: unknown) => {
    cache.blossomSessionSecret = undefined;
    throw error;
  });
  return cache.blossomSessionSecret;
}

async function loadSessionSecret(): Promise<string> {
  const existing = await sql<{ value: string }>("select value from app_secrets where name = $1", ["session"]);
  if (existing[0]?.value) return existing[0].value;
  const created = randomBytes(32).toString("base64url");
  await sql(
    `insert into app_secrets (name, value) values ('session', $1)
     on conflict (name) do nothing`,
    [created],
  );
  const stored = await sql<{ value: string }>("select value from app_secrets where name = $1", ["session"]);
  if (!stored[0]?.value) throw new Error("Could not create the session secret.");
  return stored[0].value;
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

async function sign(payload: string): Promise<string> {
  return createHmac("sha256", await sessionSecret()).update(payload).digest("base64url");
}

async function seal(value: unknown): Promise<string> {
  const payload = encode(value);
  return `${payload}.${await sign(payload)}`;
}

async function unseal<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  const split = token.lastIndexOf(".");
  if (split <= 0) return null;
  const payload = token.slice(0, split);
  const signature = token.slice(split + 1);
  const expected = await sign(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return decode<T>(payload);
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

export async function createSessionCookie(request: Request, user: Omit<SessionUser, "exp">): Promise<string> {
  const session: SessionUser = { ...user, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS };
  return cookieHeader(request, SESSION_COOKIE, await seal(session), SESSION_TTL_SECONDS);
}

export async function readSession(request: Request): Promise<SessionUser | null> {
  const session = await unseal<SessionUser>(readCookie(request, SESSION_COOKIE));
  if (!session?.sub || !session.email || session.exp * 1000 <= Date.now()) return null;
  return { ...session, emailVerified: session.emailVerified !== false };
}

export async function createOauthCookie(
  request: Request,
  state: Omit<OauthState, "exp">,
): Promise<string> {
  const payload: OauthState = { ...state, exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SECONDS };
  return cookieHeader(request, OAUTH_COOKIE, await seal(payload), OAUTH_TTL_SECONDS);
}

export async function readOauthState(request: Request): Promise<OauthState | null> {
  const state = await unseal<OauthState>(readCookie(request, OAUTH_COOKIE));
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
