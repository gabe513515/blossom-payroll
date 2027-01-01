-- Onboarding & Conversion Pack: manager-issued employee self-onboarding invites.
create table if not exists employee_self_onboarding_invites (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  email text not null default '',
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  emailed_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists employee_self_onboarding_invites_company_idx
  on employee_self_onboarding_invites (company_id, employee_id);
