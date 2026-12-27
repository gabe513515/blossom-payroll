import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { getSecurityReadiness, revokeAllOtherSessions, revokeSessionById } from "@/lib/security-readiness";
import { readSession } from "@/lib/session";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const session = await readSession(request);
    const mode = body.mode === "all_other" ? "all_other" : "single";

    if (mode === "all_other") {
      const snapshot = await getSecurityReadiness({
        companyId: manager.companyId,
        currentSessionId: session?.sid ?? null,
      });
      const emails = Array.from(new Set(snapshot.sessions.map((s) => s.email)));
      const revokedCount = await revokeAllOtherSessions({
        companyEmails: emails,
        keepSessionId: session?.sid ?? null,
      });
      await writeAudit({
        companyId: manager.companyId,
        actorSub: manager.sub,
        actorEmail: manager.email,
        action: "revoke_all_other_sessions",
        entityType: "auth_sessions",
        newValues: { revokedCount },
      });
      return viewerJson({ ok: true, revokedCount });
    }

    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    if (!sessionId) throw new HttpError(400, "Session ID is required.");
    await revokeSessionById(sessionId);
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "revoke_session",
      entityType: "auth_sessions",
      entityId: sessionId,
    });
    return viewerJson({ ok: true, revokedSessionId: sessionId });
  } catch (error) {
    return jsonError(error);
  }
}
