import {
  accountSub,
  passwordAccountByEmail,
  passwordAccountByVerifyToken,
  passwordAccountForSub,
  verifyPasswordAccount,
  verifyPasswordAccountByCode,
  type PasswordAccount,
} from "@/lib/accounts";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { appOrigin, createSessionCookie, readSession, redirectWithCookies } from "@/lib/session";
import { signedInHomePath } from "@/lib/super-admin";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const privateHeaders = { "cache-control": "private, no-store" };

async function verifiedSessionResponse(
  request: Request,
  account: PasswordAccount,
  extra: Record<string, unknown> = {},
) {
  const response = Response.json(
    {
      ok: true,
      emailVerified: true,
      redirect: signedInHomePath(account.email, true),
      ...extra,
    },
    { headers: privateHeaders },
  );
  response.headers.append(
    "set-cookie",
    await createSessionCookie(request, {
      sub: accountSub(account),
      email: account.email,
      name: account.name,
      emailVerified: true,
    }),
  );
  return response;
}

async function sessionVerifiedAccount(request: Request) {
  const session = await readSession(request);
  if (!session?.sub.startsWith("password:")) return null;
  const account = await passwordAccountForSub(session.sub);
  if (!account || !(account.emailVerified || account.companyConfirmed)) return null;
  return account;
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const next = new URL("/verify", appOrigin(request));
  if (token) next.searchParams.set("token", token);
  return redirectWithCookies(next, []);
}

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "verify-email"), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many confirmation attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const email = typeof body.email === "string" && body.email.trim() ? emailAddress(body.email) : "";

    if (token) {
      const pending = await passwordAccountByVerifyToken(token);
      if (pending?.emailVerified) {
        return verifiedSessionResponse(request, pending, { alreadyVerified: true });
      }
      try {
        const account = await verifyPasswordAccount(token);
        return verifiedSessionResponse(request, account);
      } catch (error) {
        const sessionAccount = await sessionVerifiedAccount(request);
        if (sessionAccount) return verifiedSessionResponse(request, sessionAccount, { alreadyVerified: true });
        throw error;
      }
    }

    if (email && code) {
      if (!(await rateLimit(accountKey("verify-email-code", email), 8, 15 * 60 * 1000))) {
        throw new HttpError(429, "Too many confirmation attempts. Try again later.");
      }
      const existing = await passwordAccountByEmail(email);
      if (existing?.emailVerified) {
        const session = await readSession(request);
        if (session?.sub === accountSub(existing) || session?.email.trim().toLowerCase() === existing.email) {
          return verifiedSessionResponse(request, existing, { alreadyVerified: true });
        }
        throw new HttpError(400, "This email is already confirmed. Sign in to continue.", "already_verified");
      }
      try {
        const account = await verifyPasswordAccountByCode(email, code);
        return verifiedSessionResponse(request, account);
      } catch (error) {
        if (!(await rateLimit(accountKey("verify-email-code-fail", email), 8, 15 * 60 * 1000))) {
          throw new HttpError(429, "Too many confirmation attempts. Try again later.");
        }
        throw error;
      }
    }

    const sessionAccount = await sessionVerifiedAccount(request);
    if (sessionAccount) return verifiedSessionResponse(request, sessionAccount, { alreadyVerified: true });
    throw new HttpError(400, "Enter the 6-digit confirmation code, or open the confirmation link from your email.");
  } catch (error) {
    return jsonError(error);
  }
}
