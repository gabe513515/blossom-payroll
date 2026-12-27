import { requireCompany, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { ACH_AUTH_VERSION, DPA_VERSION, GLBA_WISP_VERSION } from "@/lib/legal-contracts";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const VERSIONS: Record<string, string> = {
  dpa: DPA_VERSION,
  ach: ACH_AUTH_VERSION,
  wisp: GLBA_WISP_VERSION,
};

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const key = String(body.documentKey ?? "");
    if (!VERSIONS[key]) throw new HttpError(400, "Unknown legal document.");
    await sql(
      `insert into legal_acceptances (company_id, email, document_key, version) values ($1, $2, $3, $4)`,
      [viewer.companyId, viewer.email, key, VERSIONS[key]],
    );
    return viewerJson({ ok: true, version: VERSIONS[key] });
  } catch (error) {
    return jsonError(error);
  }
}
