import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { getPolicy, listPolicies } from "@/lib/queries";
import { asRecord, jsonError, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    return viewerJson({ policies: await listPolicies(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const inserted = await sql<{ id: number }>(
      `insert into policies (company_id, title, category, summary, body)
       values ($1, $2, $3, $4, $5)
       returning id`,
      [
        manager.companyId,
        requiredString(body.title, "Title", 120),
        requiredString(body.category, "Category", 40),
        requiredString(body.summary, "Summary", 240),
        requiredString(body.body, "Body", 12000),
      ],
    );
    return Response.json({ policy: await getPolicy(manager.companyId, inserted[0].id) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
