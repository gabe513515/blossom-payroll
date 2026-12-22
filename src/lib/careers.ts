import { sql } from "./db";
import { HttpError, emailAddress, optionalString, requiredString } from "./validate";

export function slugifyCompanyName(name: string, companyId: number): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "company"}-${companyId}`;
}

export async function ensureCareersSlug(companyId: number, name: string): Promise<string> {
  const rows = await sql<{ careers_slug: string | null; name: string }>(
    "select careers_slug, name from companies where id = $1",
    [companyId],
  );
  const existing = (rows[0]?.careers_slug ?? "").trim();
  if (existing) return existing;
  const slug = slugifyCompanyName(name || rows[0]?.name || "company", companyId);
  await sql("update companies set careers_slug = $1 where id = $2", [slug, companyId]);
  return slug;
}

export type PublicOpening = {
  id: number;
  title: string;
  departmentName: string;
  payMin: number;
  payMax: number;
  summary: string;
};

export async function publicCareersBySlug(slug: string) {
  const companies = await sql<{ id: number; name: string; careers_slug: string }>(
    "select id, name, careers_slug from companies where careers_slug = $1 and deleted_at is null",
    [slug],
  );
  const company = companies[0];
  if (!company) throw new HttpError(404, "This careers page was not found.");
  const openings = await sql<{
    id: number;
    title: string;
    department_name: string;
    pay_min: string | number;
    pay_max: string | number;
    summary: string;
  }>(
    `select o.id, o.title, d.name as department_name, o.pay_min, o.pay_max, o.summary
     from job_openings o
     join departments d on d.id = o.department_id
     where o.company_id = $1 and o.status = 'open'
     order by o.title`,
    [company.id],
  );
  return {
    companyId: company.id,
    companyName: company.name,
    slug: company.careers_slug,
    openings: openings.map((row) => ({
      id: row.id,
      title: row.title,
      departmentName: row.department_name,
      payMin: Number(row.pay_min),
      payMax: Number(row.pay_max),
      summary: row.summary,
    })),
  };
}

export async function publicOpening(openingId: number) {
  const rows = await sql<{
    id: number;
    company_id: number;
    company_name: string;
    careers_slug: string | null;
    title: string;
    department_name: string;
    pay_min: string | number;
    pay_max: string | number;
    summary: string;
    status: string;
  }>(
    `select o.id, o.company_id, c.name as company_name, c.careers_slug, o.title, d.name as department_name,
            o.pay_min, o.pay_max, o.summary, o.status
     from job_openings o
     join companies c on c.id = o.company_id
     join departments d on d.id = o.department_id
     where o.id = $1 and c.deleted_at is null`,
    [openingId],
  );
  const row = rows[0];
  if (!row || row.status !== "open") throw new HttpError(404, "This job opening is not available.");
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: row.company_name,
    slug: row.careers_slug,
    title: row.title,
    departmentName: row.department_name,
    payMin: Number(row.pay_min),
    payMax: Number(row.pay_max),
    summary: row.summary,
  };
}

export async function submitPublicApplication(input: {
  openingId: number;
  firstName: unknown;
  lastName: unknown;
  email: unknown;
  phone: unknown;
  notes: unknown;
  role?: unknown;
}) {
  const opening = await publicOpening(input.openingId);
  const firstName = requiredString(input.firstName, "First name", 60);
  const lastName = requiredString(input.lastName, "Last name", 60);
  const email = emailAddress(input.email);
  const phone = requiredString(input.phone, "Phone", 40);
  const roleNote = optionalString(input.role, "Role", 80);
  const notes = [roleNote ? `Role: ${roleNote}` : "", optionalString(input.notes, "Notes", 400)].filter(Boolean).join("\n");
  const existing = await sql<{ id: number }>(
    "select id from candidates where opening_id = $1 and lower(email) = $2 and stage <> 'declined'",
    [opening.id, email],
  );
  if (existing[0]) throw new HttpError(409, "An application for this job is already on file for that email.");
  await sql(
    `insert into candidates (opening_id, first_name, last_name, email, phone, stage, notes)
     values ($1, $2, $3, $4, $5, 'applied', $6)`,
    [opening.id, firstName, lastName, email, phone, notes],
  );
  return { ok: true, openingId: opening.id, companyName: opening.companyName };
}
