import { HttpError } from "./validate";

export const INDUSTRY_IDS = [
  "restaurant",
  "retail",
  "construction",
  "healthcare",
  "office",
  "salon",
  "warehouse",
  "cleaning",
  "other",
] as const;

export type IndustryId = (typeof INDUSTRY_IDS)[number];

export type IndustryDepartment = {
  name: string;
  color: string;
  sortOrder: number;
};

export type IndustryRole = {
  name: string;
  department: string;
  defaultPayRate: number;
};

export type Industry = {
  id: IndustryId;
  label: string;
  summary: string;
  departments: IndustryDepartment[];
  roles: IndustryRole[];
};

const COLORS = ["#1a6fe0", "#e2558a", "#2f8fd6", "#5b6fe8", "#1f8a5b", "#c4622d"] as const;

function departments(names: string[]): IndustryDepartment[] {
  return names.map((name, index) => ({
    name,
    color: COLORS[index % COLORS.length],
    sortOrder: index + 1,
  }));
}

export const INDUSTRIES: Industry[] = [
  {
    id: "restaurant",
    label: "Restaurant & Hospitality",
    summary: "Dining rooms, kitchens, bars, hotels, and guest service.",
    departments: departments(["Management", "Front of House", "Kitchen", "Bar"]),
    roles: [
      { name: "General Manager", department: "Management", defaultPayRate: 28 },
      { name: "Assistant Manager", department: "Management", defaultPayRate: 24 },
      { name: "Shift Lead", department: "Front of House", defaultPayRate: 18 },
      { name: "Server", department: "Front of House", defaultPayRate: 15 },
      { name: "Host", department: "Front of House", defaultPayRate: 14.5 },
      { name: "Head Chef", department: "Kitchen", defaultPayRate: 26 },
      { name: "Line Cook", department: "Kitchen", defaultPayRate: 17 },
      { name: "Prep Cook", department: "Kitchen", defaultPayRate: 16 },
      { name: "Bartender", department: "Bar", defaultPayRate: 16 },
    ],
  },
  {
    id: "retail",
    label: "Retail",
    summary: "Stores, shops, and customer-facing sales teams.",
    departments: departments(["Management", "Sales Floor", "Stockroom"]),
    roles: [
      { name: "Store Manager", department: "Management", defaultPayRate: 24 },
      { name: "Assistant Manager", department: "Management", defaultPayRate: 20 },
      { name: "Shift Lead", department: "Sales Floor", defaultPayRate: 17 },
      { name: "Sales Associate", department: "Sales Floor", defaultPayRate: 15 },
      { name: "Cashier", department: "Sales Floor", defaultPayRate: 14.5 },
      { name: "Stock Associate", department: "Stockroom", defaultPayRate: 15 },
    ],
  },
  {
    id: "construction",
    label: "Construction & Trades",
    summary: "Job sites, crews, and skilled trades.",
    departments: departments(["Management", "Field", "Office"]),
    roles: [
      { name: "Project Manager", department: "Management", defaultPayRate: 32 },
      { name: "Site Supervisor", department: "Field", defaultPayRate: 28 },
      { name: "Journeyman", department: "Field", defaultPayRate: 24 },
      { name: "Apprentice", department: "Field", defaultPayRate: 18 },
      { name: "Laborer", department: "Field", defaultPayRate: 17 },
      { name: "Estimator", department: "Office", defaultPayRate: 26 },
    ],
  },
  {
    id: "healthcare",
    label: "Healthcare & Wellness",
    summary: "Clinics, care teams, and wellness practices.",
    departments: departments(["Administration", "Clinical", "Front Desk"]),
    roles: [
      { name: "Practice Manager", department: "Administration", defaultPayRate: 28 },
      { name: "Nurse", department: "Clinical", defaultPayRate: 32 },
      { name: "Medical Assistant", department: "Clinical", defaultPayRate: 18 },
      { name: "Caregiver", department: "Clinical", defaultPayRate: 16 },
      { name: "Receptionist", department: "Front Desk", defaultPayRate: 16 },
    ],
  },
  {
    id: "office",
    label: "Office & Professional Services",
    summary: "Offices, agencies, and professional teams.",
    departments: departments(["Leadership", "Operations", "Administration"]),
    roles: [
      { name: "Office Manager", department: "Leadership", defaultPayRate: 26 },
      { name: "Operations Lead", department: "Operations", defaultPayRate: 24 },
      { name: "Specialist", department: "Operations", defaultPayRate: 22 },
      { name: "Coordinator", department: "Administration", defaultPayRate: 18 },
      { name: "Administrative Assistant", department: "Administration", defaultPayRate: 17 },
    ],
  },
  {
    id: "salon",
    label: "Salon & Personal Care",
    summary: "Salons, spas, and personal-care studios.",
    departments: departments(["Management", "Service Floor", "Front Desk"]),
    roles: [
      { name: "Salon Manager", department: "Management", defaultPayRate: 24 },
      { name: "Stylist", department: "Service Floor", defaultPayRate: 18 },
      { name: "Colorist", department: "Service Floor", defaultPayRate: 20 },
      { name: "Esthetician", department: "Service Floor", defaultPayRate: 18 },
      { name: "Receptionist", department: "Front Desk", defaultPayRate: 15 },
    ],
  },
  {
    id: "warehouse",
    label: "Warehouse & Logistics",
    summary: "Warehouses, fulfillment, and shipping teams.",
    departments: departments(["Management", "Warehouse Floor", "Shipping"]),
    roles: [
      { name: "Warehouse Manager", department: "Management", defaultPayRate: 26 },
      { name: "Shift Supervisor", department: "Warehouse Floor", defaultPayRate: 20 },
      { name: "Forklift Operator", department: "Warehouse Floor", defaultPayRate: 18 },
      { name: "Picker", department: "Warehouse Floor", defaultPayRate: 16 },
      { name: "Packer", department: "Shipping", defaultPayRate: 15.5 },
      { name: "Shipping Clerk", department: "Shipping", defaultPayRate: 16 },
    ],
  },
  {
    id: "cleaning",
    label: "Cleaning & Home Services",
    summary: "Cleaning crews, home services, and field teams.",
    departments: departments(["Management", "Field Crew", "Scheduling"]),
    roles: [
      { name: "Operations Manager", department: "Management", defaultPayRate: 24 },
      { name: "Crew Lead", department: "Field Crew", defaultPayRate: 18 },
      { name: "Cleaner", department: "Field Crew", defaultPayRate: 15 },
      { name: "Specialist", department: "Field Crew", defaultPayRate: 17 },
      { name: "Scheduler", department: "Scheduling", defaultPayRate: 16 },
    ],
  },
  {
    id: "other",
    label: "Other / Custom",
    summary: "Start with a small generic team, then add your own roles.",
    departments: departments(["Management", "Team"]),
    roles: [
      { name: "Manager", department: "Management", defaultPayRate: 22 },
      { name: "Team Member", department: "Team", defaultPayRate: 16 },
    ],
  },
];

const INDUSTRY_BY_ID = new Map(INDUSTRIES.map((industry) => [industry.id, industry]));

export function isIndustryId(value: unknown): value is IndustryId {
  return typeof value === "string" && INDUSTRY_BY_ID.has(value as IndustryId);
}

export function parseIndustry(value: unknown): IndustryId {
  if (isIndustryId(value)) return value;
  throw new HttpError(400, "Choose the company industry.");
}

export function industryById(value: string | null | undefined): Industry {
  if (value && isIndustryId(value)) return INDUSTRY_BY_ID.get(value)!;
  return INDUSTRY_BY_ID.get("other")!;
}

export function industryLabel(value: string | null | undefined): string {
  return industryById(value).label;
}
