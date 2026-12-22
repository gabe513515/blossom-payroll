-- Commercial readiness: overnight shifts, timekeeping, geofencing, documents,
-- 2FA, sessions, audit, encryption metadata, payroll tax, and soft delete.
-- Every statement is idempotent so Render builds can re-run migrations safely.

-- Overnight shifts: clock-out/end may be earlier than clock-in/start.
alter table timesheets drop constraint if exists timesheets_check;
alter table timesheets drop constraint if exists timesheets_clock_out_check;
alter table shifts drop constraint if exists shifts_check;
alter table shifts drop constraint if exists shifts_end_time_check;

alter table timesheets alter column clock_out drop not null;

alter table timesheets add column if not exists overnight boolean not null default false;
alter table timesheets add column if not exists missed_punch boolean not null default false;
alter table timesheets add column if not exists correction_reason text not null default '';
alter table timesheets add column if not exists clock_in_lat double precision;
alter table timesheets add column if not exists clock_in_lng double precision;
alter table timesheets add column if not exists clock_out_lat double precision;
alter table timesheets add column if not exists clock_out_lng double precision;
alter table timesheets add column if not exists gps_accuracy_meters double precision;
alter table timesheets add column if not exists geofence_flagged boolean not null default false;
alter table timesheets add column if not exists geofence_override_reason text not null default '';
alter table timesheets add column if not exists worksite_id integer;

alter table shifts add column if not exists overnight boolean not null default false;
alter table shifts add column if not exists worksite_id integer;

alter table companies add column if not exists timezone text not null default 'America/Chicago';
alter table companies add column if not exists payday_offset_days integer not null default 5;
alter table companies add column if not exists require_2fa_payroll boolean not null default false;
alter table companies add column if not exists payroll_display_name text not null default '';
alter table companies add column if not exists payroll_footer text not null default '';
alter table companies add column if not exists tax_state text not null default '';
alter table companies add column if not exists deleted_at timestamptz;
alter table companies add column if not exists retention_until timestamptz;
alter table companies add column if not exists deletion_reason text not null default '';

alter table employees add column if not exists worksite_id integer;
alter table employees add column if not exists permission_role_id integer;
alter table employees add column if not exists tax_state text not null default '';
alter table employees add column if not exists federal_withholding_override numeric(10, 2);
alter table employees add column if not exists state_withholding_override numeric(10, 2);
alter table employees add column if not exists ss_withholding_override numeric(10, 2);
alter table employees add column if not exists medicare_withholding_override numeric(10, 2);
alter table employees add column if not exists bank_last4 text not null default '';

alter table job_roles add column if not exists starter_industry text not null default '';

alter table password_accounts add column if not exists totp_secret text not null default '';
alter table password_accounts add column if not exists totp_enabled boolean not null default false;
alter table password_accounts add column if not exists email_2fa_enabled boolean not null default false;
alter table password_accounts add column if not exists backup_codes text not null default '';
alter table password_accounts add column if not exists session_version integer not null default 1;

alter table pay_stubs add column if not exists federal_withholding numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists state_withholding numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists social_security numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists medicare numeric(10, 2) not null default 0;

create table if not exists company_timekeeping (
  company_id integer primary key references companies(id),
  meal_break_minutes integer not null default 30,
  min_break_minutes integer not null default 0,
  max_break_minutes integer not null default 240,
  meal_required_after_hours numeric(5, 2) not null default 6,
  meal_paid boolean not null default false,
  rest_break_paid boolean not null default true,
  overtime_weekly_hours numeric(5, 2) not null default 40,
  overtime_daily_hours numeric(5, 2),
  overtime_multiplier numeric(4, 2) not null default 1.5,
  rounding_minutes integer not null default 0,
  rounding_mode text not null default 'nearest',
  geofence_required boolean not null default true,
  gps_accuracy_threshold_meters integer not null default 100,
  holiday_multiplier numeric(4, 2) not null default 1.5,
  updated_at timestamptz not null default now()
);

create table if not exists company_worksites (
  id serial primary key,
  company_id integer not null references companies(id),
  name text not null,
  address text not null default '',
  latitude double precision not null,
  longitude double precision not null,
  radius_meters integer not null default 150,
  timezone text not null default 'America/Chicago',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists remote_work_exceptions (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  work_date date not null,
  reason text not null default '',
  approved_by text not null default '',
  created_at timestamptz not null default now(),
  unique (employee_id, work_date)
);

create table if not exists time_punches (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  punch_type text not null,
  punched_at timestamptz not null default now(),
  work_date date not null,
  latitude double precision,
  longitude double precision,
  accuracy_meters double precision,
  worksite_id integer,
  inside_geofence boolean,
  low_accuracy boolean not null default false,
  override_reason text not null default '',
  override_by text not null default '',
  timesheet_id integer,
  created_at timestamptz not null default now()
);

create table if not exists timesheet_corrections (
  id serial primary key,
  company_id integer not null references companies(id),
  timesheet_id integer not null references timesheets(id),
  actor_sub text not null,
  actor_email text not null default '',
  reason text not null,
  old_values text not null default '{}',
  new_values text not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists company_permission_roles (
  id serial primary key,
  company_id integer not null references companies(id),
  name text not null,
  permissions text not null default '[]',
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

create table if not exists company_pay_codes (
  id serial primary key,
  company_id integer not null references companies(id),
  code text not null,
  name text not null,
  kind text not null default 'earning',
  taxable boolean not null default true,
  unique (company_id, code)
);

create table if not exists company_deductions (
  id serial primary key,
  company_id integer not null references companies(id),
  code text not null,
  name text not null,
  amount numeric(10, 2) not null default 0,
  percent numeric(6, 4) not null default 0,
  pretax boolean not null default false,
  unique (company_id, code)
);

create table if not exists company_documents (
  id serial primary key,
  company_id integer not null references companies(id),
  category text not null,
  title text not null,
  requires_ack boolean not null default false,
  current_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists company_document_versions (
  id serial primary key,
  document_id integer not null references company_documents(id),
  company_id integer not null references companies(id),
  version integer not null,
  filename text not null,
  mime_type text not null,
  byte_size integer not null,
  storage_kind text not null,
  storage_key text not null default '',
  content_base64 text not null default '',
  uploaded_by text not null default '',
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

create table if not exists document_acknowledgments (
  id serial primary key,
  company_id integer not null references companies(id),
  document_id integer not null references company_documents(id),
  version_id integer not null references company_document_versions(id),
  employee_id integer not null references employees(id),
  acknowledged_at timestamptz not null default now(),
  unique (document_id, employee_id, version_id)
);

create table if not exists auth_sessions (
  id text primary key,
  sub text not null,
  email text not null default '',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists auth_challenges (
  id text primary key,
  account_id integer,
  sub text not null,
  email text not null,
  kind text not null,
  code_hash text not null default '',
  payload text not null default '',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists password_reset_tokens (
  id serial primary key,
  account_id integer not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists rate_limit_windows (
  key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null
);

create table if not exists audit_log (
  id serial primary key,
  company_id integer,
  actor_sub text not null default '',
  actor_email text not null default '',
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  old_values text not null default '{}',
  new_values text not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists company_worksites_company_idx on company_worksites (company_id);
create index if not exists time_punches_employee_idx on time_punches (employee_id, punched_at);
create index if not exists time_punches_company_idx on time_punches (company_id, work_date);
create index if not exists timesheet_corrections_timesheet_idx on timesheet_corrections (timesheet_id);
create index if not exists company_documents_company_idx on company_documents (company_id);
create index if not exists company_document_versions_doc_idx on company_document_versions (document_id);
create index if not exists auth_sessions_sub_idx on auth_sessions (sub);
create index if not exists audit_log_company_idx on audit_log (company_id, created_at);
create index if not exists password_reset_tokens_account_idx on password_reset_tokens (account_id);
create index if not exists remote_work_exceptions_company_idx on remote_work_exceptions (company_id, work_date);

insert into company_timekeeping (company_id)
select c.id from companies c
where not exists (select 1 from company_timekeeping t where t.company_id = c.id);
