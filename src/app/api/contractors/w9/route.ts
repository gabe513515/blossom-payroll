import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { listContractorW9, readContractorW9, saveContractorW9 } from "@/lib/contractor-w9";
import { contractor1099Summary } from "@/lib/year-end";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Managers see every contractor's W-9 status (TIN masked). A contractor sees only their own. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope");
    if (scope === "me") {
      const viewer = await requireCompany(request);
      if (viewer instanceof Response) return viewer;
      if (viewer.employeeId == null) throw new HttpError(403, "Link your staff record to open your W-9.");
      return viewerJson({ w9: await readContractorW9(viewer.companyId, viewer.employeeId) });
    }
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const yearParam = url.searchParams.get("year") ?? String(new Date().getUTCFullYear());
    const year = /^\d{4}$/.test(yearParam) ? Number(yearParam) : new Date().getUTCFullYear();
    const [contractors, w9s] = await Promise.all([
      contractor1099Summary(manager.companyId, year),
      listContractorW9(manager.companyId),
    ]);
    return viewerJson({
      year,
      contractors: contractors.map((row) => {
        const w9 = w9s.get(row.employeeId);
        return {
          employeeId: row.employeeId,
          contractorName: row.contractorName,
          email: row.email,
          totalPaid: row.totalPaid,
          requires1099Nec: row.requires1099Nec,
          w9Signed: Boolean(w9?.signedAt),
          w9SignedAt: w9?.signedAt ?? null,
          tinMasked: w9?.tinMasked ?? "",
          taxClassification: w9?.taxClassification ?? null,
        };
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/** A contractor e-signs their own W-9. Managers may record a W-9 received from a contractor. */
export async function POST(request: Request) {
  try {
    const body = asRecord(await request.json());
    let companyId: number;
    let employeeId: number;
    let actor: { sub: string; email: string };
    if (body.employeeId != null) {
      const manager = await requireManager(request);
      if (manager instanceof Response) return manager;
      companyId = manager.companyId;
      employeeId = Number(body.employeeId);
      if (!Number.isInteger(employeeId) || employeeId <= 0) throw new HttpError(400, "Contractor is invalid.");
      actor = { sub: manager.sub, email: manager.email };
    } else {
      const viewer = await requireCompany(request);
      if (viewer instanceof Response) return viewer;
      if (viewer.employeeId == null) throw new HttpError(403, "Link your staff record to sign your W-9.");
      companyId = viewer.companyId;
      employeeId = viewer.employeeId;
      actor = { sub: viewer.sub, email: viewer.email };
    }
    const saved = await saveContractorW9(companyId, employeeId, body);
    await writeAudit({
      companyId,
      actorSub: actor.sub,
      actorEmail: actor.email,
      action: "contractor.w9_signed",
      entityType: "employee",
      entityId: employeeId,
      newValues: { signedAt: saved.signedAt, taxClassification: saved.taxClassification, tinLast4: saved.tinMasked.slice(-4) },
    }).catch(() => null);
    return viewerJson({ ok: true, w9: saved });
  } catch (error) {
    return jsonError(error);
  }
}
