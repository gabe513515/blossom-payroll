import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await sql("select 1 as ok");
    return Response.json({ ok: true, database: "up" }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json(
      { ok: false, database: "down", error: error instanceof Error ? error.message : "Database unavailable." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
