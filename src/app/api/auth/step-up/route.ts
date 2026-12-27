import { requireViewer, viewerJson } from "@/lib/access";
import { beginStepUpChallenge, completeStepUp } from "@/lib/step-up";
import { asRecord, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json().catch(() => ({})));
    if (body.action === "begin") {
      return viewerJson({ challenge: await beginStepUpChallenge(request) });
    }
    await completeStepUp(request, {
      password: typeof body.password === "string" ? body.password : undefined,
      code: typeof body.code === "string" ? body.code : undefined,
      challengeId: typeof body.challengeId === "string" ? body.challengeId : undefined,
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
