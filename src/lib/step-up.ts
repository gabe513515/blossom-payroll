import { passwordAccountByEmail, passwordAccountForSub } from "./accounts";
import { sql } from "./db";
import { verifyPassword } from "./password";
import { readSession } from "./session";
import { createLoginChallenge, twoFactorState, verifyLoginChallenge } from "./two-factor";
import { HttpError } from "./validate";

export const STEP_UP_WINDOW_MS = 10 * 60 * 1000;

export function stepUpEnforced(): boolean {
  return process.env.NODE_ENV === "production" || process.env.STEP_UP_REQUIRED === "1";
}

export async function markStepUp(sessionId: string): Promise<void> {
  const until = new Date(Date.now() + STEP_UP_WINDOW_MS).toISOString();
  await sql("update auth_sessions set step_up_until = $1, last_seen_at = $2 where id = $3", [
    until,
    new Date().toISOString(),
    sessionId,
  ]);
}

export async function hasRecentStepUp(request: Request): Promise<boolean> {
  if (!stepUpEnforced()) return true;
  const session = await readSession(request);
  if (!session?.sid) return false;
  const rows = await sql<{ step_up_until: string | null }>(
    "select step_up_until::text as step_up_until from auth_sessions where id = $1",
    [session.sid],
  );
  const until = rows[0]?.step_up_until;
  return Boolean(until && new Date(until).getTime() > Date.now());
}

export async function requireStepUp(request: Request): Promise<void> {
  if (await hasRecentStepUp(request)) return;
  throw new HttpError(403, "Confirm your password or authenticator code to continue.", "step_up_required");
}

export async function completeStepUp(
  request: Request,
  input: { password?: string; code?: string; challengeId?: string },
): Promise<void> {
  const session = await readSession(request);
  if (!session?.sid) throw new HttpError(401, "Sign in again to confirm this action.");
  if (input.challengeId && input.code) {
    await verifyLoginChallenge(input.challengeId, input.code);
    await markStepUp(session.sid);
    return;
  }
  if (!session.sub.startsWith("password:")) {
    throw new HttpError(400, "Enter a verification code to confirm this action.");
  }
  const account = await passwordAccountForSub(session.sub);
  if (!account) throw new HttpError(401, "Sign in again to confirm this action.");
  const withHash = await passwordAccountByEmail(account.email);
  if (input.password && withHash) {
    const ok = await verifyPassword(input.password, withHash.passwordHash);
    if (!ok) throw new HttpError(401, "That password is incorrect.");
    await markStepUp(session.sid);
    return;
  }
  throw new HttpError(400, "Enter your password or a verification code.");
}

export async function beginStepUpChallenge(
  request: Request,
): Promise<{ challengeId: string; method: "totp" | "email"; previewCode?: string } | null> {
  const session = await readSession(request);
  if (!session?.sub.startsWith("password:")) return null;
  const account = await passwordAccountForSub(session.sub);
  if (!account) return null;
  const state = await twoFactorState(account.id);
  if (!state.totpEnabled && !state.emailEnabled) return null;
  return createLoginChallenge({
    accountId: account.id,
    sub: session.sub,
    email: session.email,
    preferEmail: state.emailEnabled && !state.totpEnabled,
  });
}
