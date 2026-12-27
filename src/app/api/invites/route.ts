import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { requireCompany, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { buildTeamInviteEmail } from "@/lib/invite-mail";
import { sendMail } from "@/lib/mail";
import { accountKey, clientKey, rateLimit } from "@/lib/rate-limit";
import { requireStepUp } from "@/lib/step-up";
import { asRecord, emailAddress, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.role !== "admin" && viewer.role !== "specialist") {
      throw new HttpError(403, "Company admins and payroll specialists only.");
    }
    const invites = await sql<{ id: number; email: string; role: string; accepted_at: string | null }>(
      `select id, email, role, accepted_at::text as accepted_at
       from company_invites
       where company_id = $1
       order by id desc`,
      [viewer.companyId],
    );
    return viewerJson({ invites });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.role !== "admin" && viewer.role !== "specialist") {
      throw new HttpError(403, "Company admins and payroll specialists only.");
    }
    if (!(await rateLimit(clientKey(request, "invites"), 30, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many invites. Try again later.");
    }
    if (!(await rateLimit(accountKey("invites", viewer.email), 20, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many invites. Try again later.");
    }
    const body = asRecord(await request.json());
    const email = emailAddress(body.email);
    const role = body.role;
    if (role !== "admin" && role !== "manager" && role !== "employee") {
      throw new HttpError(400, "Invite role is invalid.");
    }
    if (role === "admin") await requireStepUp(request);
    await sql(
      `insert into company_invites (company_id, email, role, invited_by)
       values ($1, $2, $3, $4)
       on conflict (company_id, email) do update set role = excluded.role, accepted_at = null`,
      [viewer.companyId, email, role, viewer.sub],
    );
    await discardUnconfirmedPasswordAccounts(email);
    try {
      const inviteMail = buildTeamInviteEmail({ companyName: viewer.companyName, role });
      await sendMail({ to: email, subject: inviteMail.subject, text: inviteMail.text, html: inviteMail.html });
    } catch {
      // Non-blocking: invite is already saved.
    }
    return viewerJson({ ok: true }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
