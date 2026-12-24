import { sql } from "@/lib/db";
import { HttpError, optionalString, requiredString } from "@/lib/validate";

export const CUSTOM_BENEFIT_CATEGORIES = ["health", "dental", "vision", "retirement", "pto", "perk", "other"] as const;
export type CustomBenefitCategory = (typeof CUSTOM_BENEFIT_CATEGORIES)[number];

export type CustomBenefit = {
  id: number;
  name: string;
  category: CustomBenefitCategory;
  description: string;
  employerCost: number | null;
  employeeCost: number | null;
  eligibilityNote: string;
  linkUrl: string;
  updatedAt: string;
};

type Row = {
  id: number;
  name: string;
  category: string;
  description: string;
  employer_cost: string | number | null;
  employee_cost: string | number | null;
  eligibility_note: string;
  link_url: string;
  updated_at: string;
};

function money(value: string | number | null): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function map(row: Row): CustomBenefit {
  const category = (CUSTOM_BENEFIT_CATEGORIES as readonly string[]).includes(row.category)
    ? (row.category as CustomBenefitCategory)
    : "other";
  return {
    id: Number(row.id),
    name: row.name,
    category,
    description: row.description,
    employerCost: money(row.employer_cost),
    employeeCost: money(row.employee_cost),
    eligibilityNote: row.eligibility_note,
    linkUrl: row.link_url,
    updatedAt: String(row.updated_at ?? ""),
  };
}

const SELECT = `select id, name, category, description, employer_cost, employee_cost, eligibility_note, link_url, updated_at::text as updated_at
  from company_custom_benefits`;

export async function listCustomBenefits(companyId: number): Promise<CustomBenefit[]> {
  const rows = await sql<Row>(`${SELECT} where company_id = $1 order by category, name, id`, [companyId]);
  return rows.map(map);
}

export async function getCustomBenefit(companyId: number, id: number): Promise<CustomBenefit | null> {
  const rows = await sql<Row>(`${SELECT} where company_id = $1 and id = $2`, [companyId, id]);
  return rows[0] ? map(rows[0]) : null;
}

export type CustomBenefitInput = {
  name: string;
  category: CustomBenefitCategory;
  description: string;
  employerCost: number | null;
  employeeCost: number | null;
  eligibilityNote: string;
  linkUrl: string;
};

function optionalCost(value: unknown, label: string): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[$,\s]/g, "")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
    throw new HttpError(400, `${label} must be a dollar amount of 0 or more.`);
  }
  return Math.round(n * 100) / 100;
}

function optionalLink(value: unknown): string {
  const link = optionalString(value, "Link", 500);
  if (!link) return "";
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new HttpError(400, "Link must be a full web address starting with https:// or http://.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new HttpError(400, "Link must be a full web address starting with https:// or http://.");
  }
  return url.toString();
}

export function parseCustomBenefit(body: Record<string, unknown>): CustomBenefitInput {
  const categoryRaw = typeof body.category === "string" ? body.category.trim().toLowerCase() : "other";
  const category = (CUSTOM_BENEFIT_CATEGORIES as readonly string[]).includes(categoryRaw)
    ? (categoryRaw as CustomBenefitCategory)
    : null;
  if (!category) throw new HttpError(400, "Choose a benefit category.");
  return {
    name: requiredString(body.name, "Benefit name", 120),
    category,
    description: optionalString(body.description, "Description", 2000),
    employerCost: optionalCost(body.employerCost, "Employer cost"),
    employeeCost: optionalCost(body.employeeCost, "Employee cost"),
    eligibilityNote: optionalString(body.eligibilityNote, "Eligibility note", 500),
    linkUrl: optionalLink(body.linkUrl),
  };
}

export async function createCustomBenefit(companyId: number, input: CustomBenefitInput): Promise<CustomBenefit> {
  const rows = await sql<{ id: number }>(
    `insert into company_custom_benefits
      (company_id, name, category, description, employer_cost, employee_cost, eligibility_note, link_url)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [companyId, input.name, input.category, input.description, input.employerCost, input.employeeCost, input.eligibilityNote, input.linkUrl],
  );
  return (await getCustomBenefit(companyId, Number(rows[0].id)))!;
}

export async function updateCustomBenefit(companyId: number, id: number, input: CustomBenefitInput): Promise<CustomBenefit | null> {
  if (!(await getCustomBenefit(companyId, id))) return null;
  await sql(
    `update company_custom_benefits
     set name = $1, category = $2, description = $3, employer_cost = $4, employee_cost = $5,
         eligibility_note = $6, link_url = $7, updated_at = now()
     where id = $8 and company_id = $9`,
    [input.name, input.category, input.description, input.employerCost, input.employeeCost, input.eligibilityNote, input.linkUrl, id, companyId],
  );
  return getCustomBenefit(companyId, id);
}

export async function deleteCustomBenefit(companyId: number, id: number): Promise<boolean> {
  if (!(await getCustomBenefit(companyId, id))) return false;
  await sql("delete from company_custom_benefits where id = $1 and company_id = $2", [id, companyId]);
  return true;
}
