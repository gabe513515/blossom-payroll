-- Employee ACH direct-deposit authorization audit trail (NACHA / Reg E proof).
-- Nullable so existing employee rows are untouched.
alter table employees add column if not exists ach_authorized_at timestamptz;
alter table employees add column if not exists ach_authorized_version text;
alter table employees add column if not exists ach_authorized_ip text;
