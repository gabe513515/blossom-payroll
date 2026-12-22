import { accountSub, resetPasswordWithToken } from "@/lib/accounts";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { revokeSessionsForSub } from "@/lib/session";
import { twoFactorRequired, twoFactorState } from "@/lib/two-factor";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await rateLimit(clientKey(request, "reset-complete"), 8, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many reset attempts. Try again later.");
    }
    const body = asRecord(await request.json());
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";
    const account = await resetPasswordWithToken(token, password);
    await revokeSessionsForSub(accountSub(account));
    const state = await twoFactorState(account.id);
    return Response.json(
      { ok: true, needs2fa: twoFactorRequired(state) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
