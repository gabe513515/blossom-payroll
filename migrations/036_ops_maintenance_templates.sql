-- Live Preventive Maintenance Tracker for the free Operations Templates Library.
-- Idempotent so Render builds and local SQLite can re-run safely.

create table if not exists ops_maintenance_assets (
  id serial primary key,
  company_id integer not null references companies(id),
  equipment_name text not null,
  serial_location text not null default '',
  frequency text not null,
  last_serviced date,
  next_due date,
  technician_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ops_maintenance_assets_company_idx
  on ops_maintenance_assets (company_id, next_due, equipment_name);
