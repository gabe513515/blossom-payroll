import { requireCompany, viewerJson } from "@/lib/access";
import {
  createSelfOnboardingInvite,
  listSelfOnboardingInvites,
  revokeSelfOnboardingInvite,
} from "@/lib/self-onboarding";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

function canInvite(role: string): boolean {
  return role === "admin" || role === "specialist" || role === "manager";
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canInvite(viewer.role)) throw new HttpError(403, "Company admins, payroll specialists, and managers only.");
    return viewerJson({ invites: await listSelfOnboardingInvites(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canInvite(viewer.role)) throw new HttpError(403, "Company admins, payroll specialists, and managers only.");
    if (!(await rateLimit(clientKey(request, "self-onboarding-invites"), 40, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many invite links. Try again later.");
    }
    if (!(await rateLimit(accountKey("self-onboarding-invites", viewer.email), 30, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many invite links. Try again later.");
    }
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const result = await createSelfOnboardingInvite({
      companyId: viewer.companyId,
      employeeId,
      email: body.email,
      sendEmail: body.sendEmail === true,
      expiresInDays: body.expiresInDays,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
    });
    return viewerJson(result, 201);
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (!canInvite(viewer.role)) throw new HttpError(403, "Company admins, payroll specialists, and managers only.");
    const body = asRecord(await request.json());
    await revokeSelfOnboardingInvite({
      companyId: viewer.companyId,
      inviteId: requiredId(body.inviteId, "Invite"),
      actorSub: viewer.sub,
      actorEmail: viewer.email,
    });
    return viewerJson({ ok: true, invites: await listSelfOnboardingInvites(viewer.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
