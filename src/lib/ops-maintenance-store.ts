import { businessToday, isIsoDate } from "./dates";
import { sql } from "./db";
import {
  maintenanceDueStatus,
  nextDueFromService,
  parseMaintenanceFrequency,
  resolveNextDue,
  type MaintenanceAsset,
  type MaintenanceAssetInput,
  type MaintenanceFrequency,
} from "./ops-maintenance";
import { HttpError, optionalString, requiredString } from "./validate";

type AssetRow = {
  id: number;
  company_id: number;
  equipment_name: string;
  serial_location: string;
  frequency: string;
  last_serviced: string | Date | null;
  next_due: string | Date | null;
  technician_notes: string;
  created_at: string;
  updated_at: string;
};

function asDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function optionalDate(value: unknown, label: string): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || !isIsoDate(value.slice(0, 10))) {
    throw new HttpError(400, `${label} must be a date.`);
  }
  return value.slice(0, 10);
}

function mapAsset(row: AssetRow, today: string): MaintenanceAsset {
  const lastServiced = asDate(row.last_serviced);
  const nextDue = asDate(row.next_due);
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    equipmentName: row.equipment_name,
    serialLocation: row.serial_location ?? "",
    frequency: parseMaintenanceFrequency(row.frequency),
    lastServiced,
    nextDue,
    technicianNotes: row.technician_notes ?? "",
    status: maintenanceDueStatus(nextDue, today),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export function parseMaintenanceInput(body: Record<string, unknown>): MaintenanceAssetInput {
  const frequency = parseMaintenanceFrequency(body.frequency);
  const lastServiced = optionalDate(body.lastServiced, "Last serviced");
  const nextDue = resolveNextDue({
    lastServiced,
    nextDue: optionalDate(body.nextDue, "Next due"),
    frequency,
  });
  return {
    equipmentName: requiredString(body.equipmentName, "Equipment/Asset", 120),
    serialLocation: optionalString(body.serialLocation, "Serial/Location", 120),
    frequency,
    lastServiced,
    nextDue,
    technicianNotes: optionalString(body.technicianNotes, "Technician/Notes", 500),
  };
}

export async function listMaintenanceAssets(companyId: number, today = businessToday()): Promise<MaintenanceAsset[]> {
  const rows = await sql<AssetRow>(
    `select id, company_id, equipment_name, serial_location, frequency, last_serviced, next_due,
            technician_notes, created_at, updated_at
     from ops_maintenance_assets
     where company_id = $1
     order by case when next_due is null then 1 else 0 end, next_due, equipment_name, id`,
    [companyId],
  );
  return rows.map((row) => mapAsset(row, today));
}

export async function getMaintenanceAsset(
  companyId: number,
  id: number,
  today = businessToday(),
): Promise<MaintenanceAsset> {
  const rows = await sql<AssetRow>(
    `select id, company_id, equipment_name, serial_location, frequency, last_serviced, next_due,
            technician_notes, created_at, updated_at
     from ops_maintenance_assets
     where company_id = $1 and id = $2`,
    [companyId, id],
  );
  if (!rows[0]) throw new HttpError(404, "That maintenance item was not found.");
  return mapAsset(rows[0], today);
}

export async function createMaintenanceAsset(
  companyId: number,
  input: MaintenanceAssetInput,
  today = businessToday(),
): Promise<MaintenanceAsset> {
  const inserted = await sql<{ id: number }>(
    `insert into ops_maintenance_assets
      (company_id, equipment_name, serial_location, frequency, last_serviced, next_due, technician_notes)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning id`,
    [
      companyId,
      input.equipmentName,
      input.serialLocation,
      input.frequency,
      input.lastServiced || null,
      input.nextDue || null,
      input.technicianNotes,
    ],
  );
  return getMaintenanceAsset(companyId, inserted[0].id, today);
}

export async function updateMaintenanceAsset(
  companyId: number,
  id: number,
  input: MaintenanceAssetInput,
  today = businessToday(),
): Promise<MaintenanceAsset> {
  await getMaintenanceAsset(companyId, id, today);
  await sql(
    `update ops_maintenance_assets
     set equipment_name = $3,
         serial_location = $4,
         frequency = $5,
         last_serviced = $6,
         next_due = $7,
         technician_notes = $8,
         updated_at = now()
     where company_id = $1 and id = $2`,
    [
      companyId,
      id,
      input.equipmentName,
      input.serialLocation,
      input.frequency,
      input.lastServiced || null,
      input.nextDue || null,
      input.technicianNotes,
    ],
  );
  return getMaintenanceAsset(companyId, id, today);
}

export async function markMaintenanceServiced(
  companyId: number,
  id: number,
  servicedOn: string,
  notes: string,
  today = businessToday(),
): Promise<MaintenanceAsset> {
  const current = await getMaintenanceAsset(companyId, id, today);
  const lastServiced = servicedOn || today;
  const nextDue = nextDueFromService(lastServiced, current.frequency as MaintenanceFrequency);
  await sql(
    `update ops_maintenance_assets
     set last_serviced = $3,
         next_due = $4,
         technician_notes = $5,
         updated_at = now()
     where company_id = $1 and id = $2`,
    [companyId, id, lastServiced, nextDue, notes || current.technicianNotes],
  );
  return getMaintenanceAsset(companyId, id, today);
}

export async function deleteMaintenanceAsset(companyId: number, id: number): Promise<void> {
  await getMaintenanceAsset(companyId, id);
  await sql("delete from ops_maintenance_assets where company_id = $1 and id = $2", [companyId, id]);
}
