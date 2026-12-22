export const PERMISSIONS = [
  "approve_timesheets",
  "view_pay_rates",
  "view_payroll",
  "run_payroll",
  "manage_documents",
  "manage_roles",
  "manage_employees",
  "view_bank",
  "edit_bank",
  "manage_company",
  "view_audit",
  "manage_timekeeping",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<"admin" | "specialist" | "manager" | "employee", Permission[]> = {
  admin: [...PERMISSIONS],
  specialist: [
    "approve_timesheets",
    "view_pay_rates",
    "view_payroll",
    "run_payroll",
    "manage_documents",
    "manage_employees",
    "view_bank",
    "edit_bank",
    "view_audit",
    "manage_timekeeping",
  ],
  manager: ["approve_timesheets", "manage_documents"],
  employee: [],
};

export function parsePermissions(value: string | null | undefined): Permission[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Permission => PERMISSIONS.includes(item as Permission));
  } catch {
    return [];
  }
}

export function hasPermission(
  role: "admin" | "specialist" | "manager" | "employee",
  permission: Permission,
  custom?: Permission[] | null,
): boolean {
  if (role === "admin") return true;
  if (custom && custom.length > 0) return custom.includes(permission);
  return DEFAULT_ROLE_PERMISSIONS[role].includes(permission);
}
