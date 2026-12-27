import { requireManager } from "@/lib/access";
import { listAudit } from "@/lib/audit";
import { computeAuditChainHash, formatAuditEvidenceCsv } from "@/lib/security-readiness";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const format = url.searchParams.get("format") === "json" ? "json" : "csv";
    const entries = await listAudit(manager.companyId, 2000);
    const ordered = [...entries].reverse();
    const chainHash = computeAuditChainHash(ordered);

    if (format === "json") {
      return new Response(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            companyId: manager.companyId,
            totalEntries: ordered.length,
            chainHash,
            entries: ordered,
          },
          null,
          2,
        ),
        {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="blossom-audit-evidence-${manager.companyId}.json"`,
            "cache-control": "private, no-store",
          },
        },
      );
    }

    const csv = formatAuditEvidenceCsv(ordered, chainHash);
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="blossom-audit-evidence-${manager.companyId}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
