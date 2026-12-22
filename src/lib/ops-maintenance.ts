import { addDays, formatIsoDate, parseIsoDate } from "./dates";
import { csvWithCompanyHeader } from "./ops-csv";
import { HttpError } from "./validate";

export const MAINTENANCE_FREQUENCIES = ["daily", "weekly", "monthly", "quarterly", "annual"] as const;
export type MaintenanceFrequency = (typeof MAINTENANCE_FREQUENCIES)[number];

export const MAINTENANCE_DUE_SOON_DAYS = 7;

export type MaintenanceDueStatus = "overdue" | "due_soon" | "ok" | "unscheduled";

export type MaintenanceAssetInput = {
  equipmentName: string;
  serialLocation: string;
  frequency: MaintenanceFrequency;
  lastServiced: string;
  nextDue: string;
  technicianNotes: string;
};

export type MaintenanceAsset = MaintenanceAssetInput & {
  id: number;
  companyId: number;
  status: MaintenanceDueStatus;
  createdAt: string;
  updatedAt: string;
};

export function parseMaintenanceFrequency(value: unknown): MaintenanceFrequency {
  if (typeof value !== "string") throw new HttpError(400, "Frequency is required.");
  const normalized = value.trim().toLowerCase();
  if ((MAINTENANCE_FREQUENCIES as readonly string[]).includes(normalized)) {
    return normalized as MaintenanceFrequency;
  }
  throw new HttpError(400, "Frequency must be daily, weekly, monthly, quarterly, or annual.");
}

export function addMonthsClamped(iso: string, months: number): string {
  const date = parseIsoDate(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return formatIsoDate(date);
}

export function nextDueFromService(lastServiced: string, frequency: MaintenanceFrequency): string {
  if (frequency === "daily") return addDays(lastServiced, 1);
  if (frequency === "weekly") return addDays(lastServiced, 7);
  if (frequency === "monthly") return addMonthsClamped(lastServiced, 1);
  if (frequency === "quarterly") return addMonthsClamped(lastServiced, 3);
  return addMonthsClamped(lastServiced, 12);
}

export function maintenanceDueStatus(
  nextDue: string | null | undefined,
  today: string,
  dueSoonDays = MAINTENANCE_DUE_SOON_DAYS,
): MaintenanceDueStatus {
  const due = (nextDue ?? "").slice(0, 10);
  if (!due) return "unscheduled";
  if (due < today) return "overdue";
  if (due <= addDays(today, dueSoonDays)) return "due_soon";
  return "ok";
}

export function maintenanceStatusLabel(status: MaintenanceDueStatus): string {
  if (status === "overdue") return "Overdue";
  if (status === "due_soon") return "Due soon";
  if (status === "unscheduled") return "Needs date";
  return "On track";
}

export function resolveNextDue(input: {
  lastServiced: string;
  nextDue: string;
  frequency: MaintenanceFrequency;
}): string {
  if (input.nextDue) return input.nextDue;
  if (input.lastServiced) return nextDueFromService(input.lastServiced, input.frequency);
  return "";
}

export function maintenanceScheduleCsv(companyName: string, assets: MaintenanceAsset[]): string {
  return csvWithCompanyHeader(
    companyName,
    "Preventive Maintenance Schedule",
    [
      "Equipment/Asset",
      "Serial/Location",
      "Frequency",
      "Last Serviced",
      "Next Due",
      "Technician/Notes",
      "Status",
    ],
    assets.map((asset) => [
      asset.equipmentName,
      asset.serialLocation,
      asset.frequency,
      asset.lastServiced,
      asset.nextDue,
      asset.technicianNotes,
      maintenanceStatusLabel(asset.status),
    ]),
  );
}

export function blankMaintenanceCsv(companyName: string, rowCount = 12): string {
  return csvWithCompanyHeader(
    companyName,
    "Preventive Maintenance Schedule Chart",
    [
      "Equipment/Asset",
      "Serial/Location",
      "Frequency (Daily / Weekly / Monthly / Quarterly / Annual)",
      "Last Serviced",
      "Next Due",
      "Technician/Notes",
      "Status",
    ],
    Array.from({ length: rowCount }, () => ["", "", "", "", "", "", ""]),
  );
}
