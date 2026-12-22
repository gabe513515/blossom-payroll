-- New-hire offer letters, onboarding tokens, and Form I-9 records.
-- Compatible with PostgreSQL and SQLite. Tokens are stored as hashes only.

create table if not exists hire_offers (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer references employees(id),
  candidate_id integer references candidates(id),
  first_name text not null,
  last_name text not null,
  email text not null,
  role text not null,
  role_id integer references job_roles(id),
  department_id integer not null references departments(id),
  pay_rate numeric(8, 2) not null,
  pay_frequency text not null default 'biweekly',
  start_date date not null,
  custom_message text not null default '',
  status text not null default 'offer_sent',
  token_hash text not null unique,
  token_expires_at timestamptz not null,
  email_status text not null default 'preview',
  email_subject text not null default '',
  email_body text not null default '',
  offer_signature text not null default '',
  offer_signed_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, email)
);

create index if not exists hire_offers_company_idx on hire_offers (company_id);
create index if not exists hire_offers_employee_idx on hire_offers (employee_id);

create table if not exists employee_onboarding (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null unique references employees(id),
  offer_id integer references hire_offers(id),
  phone text not null default '',
  address_line1 text not null default '',
  address_line2 text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  emergency_name text not null default '',
  emergency_phone text not null default '',
  emergency_relation text not null default '',
  w4_filing_status text not null default '',
  w4_extra_withholding numeric(8, 2) not null default 0,
  bank_name text not null default '',
  bank_routing_last4 text not null default '',
  bank_account_last4 text not null default '',
  bank_account_type text not null default '',
  details_completed_at timestamptz,
  i9_legal_first_name text not null default '',
  i9_legal_last_name text not null default '',
  i9_other_last_names text not null default '',
  i9_address text not null default '',
  i9_date_of_birth date,
  i9_ssn_last4 text not null default '',
  i9_citizenship text not null default '',
  i9_uscis_number_last4 text not null default '',
  i9_work_auth_expires date,
  i9_attested boolean not null default false,
  i9_employee_signature text not null default '',
  i9_employee_signed_at timestamptz,
  i9_list_type text not null default '',
  i9_list_a_title text not null default '',
  i9_list_a_authority text not null default '',
  i9_list_a_number_last4 text not null default '',
  i9_list_a_expires date,
  i9_list_b_title text not null default '',
  i9_list_b_authority text not null default '',
  i9_list_b_number_last4 text not null default '',
  i9_list_b_expires date,
  i9_list_c_title text not null default '',
  i9_list_c_authority text not null default '',
  i9_list_c_number_last4 text not null default '',
  i9_list_c_expires date,
  i9_first_day date,
  i9_employer_name text not null default '',
  i9_employer_title text not null default '',
  i9_employer_signed_at timestamptz,
  i9_status text not null default 'not_started',
  onboarding_status text not null default 'offer_sent',
  verified_by_name text not null default '',
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists employee_onboarding_company_idx on employee_onboarding (company_id);

insert into employee_onboarding (company_id, employee_id, phone, onboarding_status, i9_status)
select e.company_id, e.id, e.phone, 'verified', 'not_started'
from employees e
where not exists (
  select 1 from employee_onboarding o where o.employee_id = e.id
);
