import { clearCookieHeader, PENDING_2FA_COOKIE, revokeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  await revokeSession(request);
  const response = Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  response.headers.append("set-cookie", clearCookieHeader(request, "blossom_session"));
  response.headers.append("set-cookie", clearCookieHeader(request, "blossom_oauth"));
  response.headers.append("set-cookie", clearCookieHeader(request, PENDING_2FA_COOKIE));
  return response;
}
