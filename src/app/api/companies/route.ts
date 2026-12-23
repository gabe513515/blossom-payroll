import { discardUnconfirmedPasswordAccounts } from "@/lib/accounts";
import { accessDenied, emailBelongsToEmployee, requireViewer, viewerJson } from "@/lib/access";
import { createCompany } from "@/lib/companies";
import { sql } from "@/lib/db";
import { parseIndustry } from "@/lib/industries";
import { asRecord, emailAddress, jsonError, payFrequency, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before opening payroll.");

    const body = asRecord(await request.json());
    const name = requiredString(body.name, "Company name", 80);
    const industry = parseIndustry(body.industry);
    const schedule = body.paySchedule == null ? "biweekly" : payFrequency(body.paySchedule);
    const worksite =
      body.latitude != null && body.longitude != null
        ? {
            address: typeof body.address === "string" ? body.address : "",
            latitude: Number(body.latitude),
            longitude: Number(body.longitude),
            radiusMeters: body.radiusMeters == null ? 150 : Number(body.radiusMeters),
            timezone: typeof body.timezone === "string" && body.timezone ? body.timezone : "America/Chicago",
          }
        : undefined;

    if (viewer.firm) {
      const ownerEmail = emailAddress(body.ownerEmail);
      const company = await createCompany(name, viewer.sub, viewer.email, "invite", industry, schedule, worksite);
      await sql(
        `insert into company_invites (company_id, email, role, invited_by)
         values ($1, $2, 'admin', $3)`,
        [company.id, ownerEmail, viewer.sub],
      );
      await discardUnconfirmedPasswordAccounts(ownerEmail);
      return viewerJson({ company, ownerEmail }, 201);
    }

    if (viewer.companyId != null) return accessDenied("This sign-in already belongs to a company.");
    if (await emailBelongsToEmployee(viewer.email)) {
      return accessDenied(
        "This email is already on an employer's team. Sign in with it to open your employee dashboard instead of creating a new company.",
      );
    }
    const company = await createCompany(name, viewer.sub, viewer.email, "self", industry, schedule, worksite);
    return viewerJson({ company }, 201);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "That company invite or sign-in is already in use." }, { status: 409 });
    }
    return jsonError(error);
  }
}

export async function GET(request: Request) {
  try {
    const viewer = await requireViewer(request);
    if (viewer instanceof Response) return viewer;
    if (!viewer.emailVerified) return accessDenied("Confirm this email before opening payroll.");
    if (!viewer.firm) {
      if (viewer.companyId == null) return viewerJson({ companies: [] });
      return viewerJson({ companies: [{ id: viewer.companyId, name: viewer.companyName }] });
    }
    const companies = await sql<{ id: number; name: string }>("select id, name from companies where deleted_at is null order by name");
    return viewerJson({ companies, activeCompanyId: viewer.companyId });
  } catch (error) {
    return jsonError(error);
  }
}
