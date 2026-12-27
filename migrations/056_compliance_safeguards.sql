-- Compliance safeguards: append-only punch edits, timesheet attestations,
-- employer payroll sign-off, corrective acknowledgement/refusal, and legal acceptance.

create table if not exists punch_edit_audit (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer,
  timesheet_id integer,
  action text not null,
  original_value text not null default '{}',
  new_value text not null default '{}',
  actor_sub text not null,
  actor_name text not null default '',
  actor_email text not null default '',
  proxy_actor_sub text not null default '',
  proxy_actor_name text not null default '',
  edit_reason text not null,
  created_at timestamptz not null default now()
);

create index if not exists punch_edit_audit_company_idx
  on punch_edit_audit (company_id, created_at desc, id desc);

create table if not exists timesheet_attestations (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  period_start date not null,
  period_end date not null,
  status text not null,
  note text not null default '',
  attested_at timestamptz not null default now(),
  unique (company_id, employee_id, period_start, period_end)
);

create table if not exists payroll_approvals (
  id serial primary key,
  company_id integer not null references companies(id),
  pay_run_id integer,
  period_start date not null,
  period_end date not null,
  actor_sub text not null,
  actor_name text not null default '',
  actor_email text not null default '',
  sign_off_name text not null,
  gross_total numeric not null default 0,
  net_total numeric not null default 0,
  approved_at timestamptz not null default now()
);

alter table corrective_actions add column if not exists employee_statement text not null default '';
alter table corrective_actions add column if not exists declined_at timestamptz;
alter table corrective_actions add column if not exists declined_by_name text not null default '';
alter table corrective_actions add column if not exists declined_witness_note text not null default '';

create table if not exists legal_acceptance_log (
  id serial primary key,
  user_id text not null,
  email text not null default '',
  document_type text not null,
  version text not null,
  accepted_at timestamptz not null default now(),
  user_agent text not null default ''
);

create index if not exists legal_acceptance_log_email_idx
  on legal_acceptance_log (email, accepted_at desc, id desc);
