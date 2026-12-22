import { clearCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const response = Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  response.headers.append("set-cookie", clearCookieHeader(request, "blossom_session"));
  response.headers.append("set-cookie", clearCookieHeader(request, "blossom_oauth"));
  return response;
}
