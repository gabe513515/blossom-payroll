-- Security hardening, 50-state compliance, and ADP-parity payroll features.

alter table auth_sessions add column if not exists last_seen_at timestamptz;
alter table auth_sessions add column if not exists step_up_until timestamptz;
alter table auth_sessions add column if not exists idle_timeout_minutes integer not null default 0;

create table if not exists login_lockouts (
  email text primary key,
  failures integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists security_events (
  id serial primary key,
  kind text not null,
  actor_email text not null default '',
  ip text not null default '',
  detail text not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists security_events_kind_idx on security_events (kind, created_at);

create table if not exists punch_edit_audit (
  id serial primary key,
  company_id integer,
  timesheet_id integer,
  actor_sub text not null default '',
  actor_email text not null default '',
  action text not null,
  old_values text not null default '{}',
  new_values text not null default '{}',
  created_at timestamptz not null default now()
);

alter table employees add column if not exists bank_verification_status text not null default 'unverified';
alter table employees add column if not exists microdeposit_a text not null default '';
alter table employees add column if not exists microdeposit_b text not null default '';
alter table employees add column if not exists bank_verified_at timestamptz;
alter table employees add column if not exists locality text not null default '';
alter table employees add column if not exists tip_credit boolean not null default false;
alter table employees add column if not exists tipped_wage numeric(10, 2);
alter table employees add column if not exists workers_comp_class text not null default '';
alter table employees add column if not exists hire_reported_at timestamptz;

alter table companies add column if not exists locality text not null default '';
alter table companies add column if not exists suta_state text not null default '';
alter table companies add column if not exists ach_funding_hold boolean not null default false;

alter table pay_runs add column if not exists run_kind text not null default 'regular';
alter table pay_runs add column if not exists voided_at timestamptz;
alter table pay_runs add column if not exists original_run_id integer;
alter table pay_runs add column if not exists funding_status text not null default 'pending';

alter table pay_stubs add column if not exists local_withholding numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists sdi_withholding numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists pfml_withholding numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists double_time_hours numeric(10, 2) not null default 0;
alter table pay_stubs add column if not exists double_time_pay numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists bonus_pay numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists commission_pay numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists reimbursement_pay numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists garnishment_total numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists meal_penalty_pay numeric(12, 2) not null default 0;
alter table pay_stubs add column if not exists tip_makeup_pay numeric(12, 2) not null default 0;

create table if not exists employee_pay_rates (
  id serial primary key,
  company_id integer not null,
  employee_id integer not null,
  job_code text not null default '',
  label text not null default '',
  hourly_rate numeric(10, 2) not null,
  created_at timestamptz not null default now()
);

create table if not exists supplemental_earnings (
  id serial primary key,
  company_id integer not null,
  employee_id integer not null,
  kind text not null,
  amount numeric(12, 2) not null,
  supplemental_flat_22 boolean not null default false,
  pay_run_id integer,
  created_at timestamptz not null default now()
);

create table if not exists ach_returns (
  id serial primary key,
  company_id integer not null,
  pay_run_id integer,
  employee_id integer,
  return_code text not null,
  amount numeric(12, 2) not null default 0,
  status text not null default 'open',
  retry_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists wage_garnishments (
  id serial primary key,
  company_id integer not null,
  employee_id integer not null,
  kind text not null,
  case_id text not null default '',
  payee text not null default '',
  amount numeric(12, 2) not null default 0,
  percent numeric(6, 3) not null default 0,
  priority integer not null default 100,
  supporting_others boolean not null default false,
  arrears_over_12_weeks boolean not null default false,
  remaining_balance numeric(12, 2),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists garnishment_remittances (
  id serial primary key,
  company_id integer not null,
  garnishment_id integer not null,
  pay_run_id integer not null,
  amount numeric(12, 2) not null,
  agency text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists new_hire_reports (
  id serial primary key,
  company_id integer not null,
  employee_id integer not null,
  hire_date text not null,
  due_date text not null,
  status text not null default 'pending',
  state text not null default '',
  exported_at timestamptz,
  check_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sick_leave_balances (
  employee_id integer primary key,
  company_id integer not null,
  accrued_hours numeric(10, 2) not null default 0,
  used_hours numeric(10, 2) not null default 0,
  year integer not null,
  updated_at timestamptz not null default now()
);

create table if not exists legal_acceptances (
  id serial primary key,
  company_id integer,
  email text not null,
  document_key text not null,
  version text not null,
  accepted_at timestamptz not null default now()
);

create table if not exists accounting_connections (
  company_id integer primary key,
  provider text not null default '',
  realm_id text not null default '',
  access_token text not null default '',
  refresh_token text not null default '',
  mapping text not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists benefit_elections (
  id serial primary key,
  company_id integer not null,
  employee_id integer not null,
  kind text not null,
  pretax boolean not null default true,
  employee_amount numeric(12, 2) not null default 0,
  employer_match_percent numeric(6, 3) not null default 0,
  annual_limit numeric(12, 2),
  ytd_employee numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

create or replace function blossom_append_only() returns trigger as $$
begin
  raise exception '% is append-only', TG_TABLE_NAME;
end;
$$ language plpgsql;

drop trigger if exists audit_log_no_update on audit_log;
create trigger audit_log_no_update before update on audit_log for each row execute procedure blossom_append_only();
drop trigger if exists audit_log_no_delete on audit_log;
create trigger audit_log_no_delete before delete on audit_log for each row execute procedure blossom_append_only();
drop trigger if exists punch_edit_audit_no_update on punch_edit_audit;
create trigger punch_edit_audit_no_update before update on punch_edit_audit for each row execute procedure blossom_append_only();
drop trigger if exists punch_edit_audit_no_delete on punch_edit_audit;
create trigger punch_edit_audit_no_delete before delete on punch_edit_audit for each row execute procedure blossom_append_only();
