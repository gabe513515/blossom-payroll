import { requireManager, viewerJson } from "@/lib/access";
import {
  buildComplianceDocPdf,
  buildExternalReadinessChecklist,
  generateCompliancePack,
  type ComplianceDocKey,
} from "@/lib/compliance-pack";
import { decryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { getCompanyProfile } from "@/lib/queries";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const DOC_KEYS = new Set<ComplianceDocKey>(["terms", "privacy", "dpa", "ach", "wisp", "breach"]);

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const [company, einRows] = await Promise.all([
      getCompanyProfile(manager.companyId),
      sql<{ ein: string | null }>("select ein from companies where id = $1", [manager.companyId]),
    ]);
    const ein = decryptSecret(einRows[0]?.ein ?? "").trim();
    const defaults = {
      legalName: company.name || "",
      ein,
      registeredAddress: "",
      stateOfFormation: company.tax_state || "TX",
      supportEmail: manager.email || "support@blossompayroll.com",
    };
    const docs = generateCompliancePack(defaults);
    const externalChecklist = buildExternalReadinessChecklist(defaults);
    return viewerJson({
      defaults,
      documents: docs.map((d) => ({ key: d.key, title: d.title, summary: d.summary })),
      externalChecklist,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const entity = {
      legalName: typeof body.legalName === "string" ? body.legalName : "",
      ein: typeof body.ein === "string" ? body.ein : "",
      registeredAddress: typeof body.registeredAddress === "string" ? body.registeredAddress : "",
      stateOfFormation: typeof body.stateOfFormation === "string" ? body.stateOfFormation : "TX",
      supportEmail: typeof body.supportEmail === "string" ? body.supportEmail : manager.email,
      effectiveDate: typeof body.effectiveDate === "string" ? body.effectiveDate : undefined,
    };
    const docs = generateCompliancePack(entity);
    const format = typeof body.format === "string" ? body.format : "json";
    const docKey = typeof body.docKey === "string" ? (body.docKey as ComplianceDocKey) : null;

    if (docKey) {
      if (!DOC_KEYS.has(docKey)) throw new HttpError(400, "Unknown compliance document key.");
      const doc = docs.find((d) => d.key === docKey)!;
      if (format === "pdf") {
        const pdf = buildComplianceDocPdf(doc);
        return new Response(new Uint8Array(pdf), {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="blossom-${doc.key}.pdf"`,
            "cache-control": "private, no-store",
          },
        });
      }
      if (format === "html") {
        return new Response(doc.printableHtml, {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-disposition": `attachment; filename="blossom-${doc.key}.html"`,
            "cache-control": "private, no-store",
          },
        });
      }
      return viewerJson({ document: doc });
    }

    return viewerJson({
      documents: docs,
      externalChecklist: buildExternalReadinessChecklist(entity),
    });
  } catch (error) {
    return jsonError(error);
  }
}
