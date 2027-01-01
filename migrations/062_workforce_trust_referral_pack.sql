-- Workforce, Trust & Referral Pack:
-- 1) Workforce reminder deduplication log
-- 2) Offer letters & e-signed handbook acknowledgements
-- 3) Expense reimbursements & IRS mileage claims
-- 4) Real system status check history
-- 5) Referral codes, signup attributions, conversions & free-month credits

create table if not exists workforce_reminder_log (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer references employees(id),
  reminder_type text not null,
  reminder_key text not null,
  channel text not null default 'in_app',
  subject text not null default '',
  detail text not null default '',
  email_status text not null default 'skipped',
  created_at timestamptz not null default now(),
  unique (company_id, reminder_key)
);

create index if not exists workforce_reminder_log_company_idx
  on workforce_reminder_log (company_id, created_at desc);

create table if not exists hr_document_acknowledgements (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  doc_type text not null check (doc_type in ('offer_letter', 'handbook')),
  title text not null,
  body text not null,
  source_id integer,
  status text not null default 'pending' check (status in ('pending', 'signed')),
  sent_by_sub text not null default '',
  sent_by_email text not null default '',
  sent_at timestamptz not null default now(),
  signed_name text not null default '',
  signed_at timestamptz,
  signer_ip text not null default '',
  signer_user_agent text not null default '',
  signature_hash text not null default ''
);

create index if not exists hr_doc_ack_company_emp_idx
  on hr_document_acknowledgements (company_id, employee_id, status);

create table if not exists expense_reimbursements (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  kind text not null check (kind in ('expense', 'mileage')),
  category text not null default 'General',
  description text not null,
  expense_date date not null,
  miles numeric(10, 2),
  mileage_rate numeric(8, 4),
  mileage_rate_source text not null default '',
  amount numeric(10, 2) not null check (amount > 0),
  receipt_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'paid')),
  reviewed_by_sub text not null default '',
  reviewed_by_email text not null default '',
  reviewed_at timestamptz,
  review_note text not null default '',
  pay_run_id integer references pay_runs(id),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists expense_reimbursements_company_status_idx
  on expense_reimbursements (company_id, status, employee_id);

create table if not exists system_status_checks (
  id serial primary key,
  overall_status text not null,
  web_ok boolean not null default true,
  db_ok boolean not null default true,
  db_latency_ms integer not null default 0,
  payroll_engine_ok boolean not null default true,
  firewall_ok boolean not null default true,
  email_configured boolean not null default false,
  details_json text not null default '{}',
  checked_at timestamptz not null default now()
);

create index if not exists system_status_checks_checked_at_idx
  on system_status_checks (checked_at desc);

create table if not exists referral_codes (
  id serial primary key,
  code text not null unique,
  owner_type text not null check (owner_type in ('employer', 'partner')),
  company_id integer references companies(id),
  owner_sub text not null,
  owner_email text not null,
  label text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists referral_codes_owner_idx
  on referral_codes (owner_sub, company_id);

create table if not exists referral_attributions (
  id serial primary key,
  referral_code_id integer not null references referral_codes(id),
  code text not null,
  referred_email text not null,
  referred_sub text not null default '',
  referred_company_id integer references companies(id),
  status text not null default 'signed_up' check (status in ('signed_up', 'converted')),
  credit_months integer not null default 0,
  credit_status text not null default 'pending' check (credit_status in ('pending', 'earned', 'applied')),
  signed_up_at timestamptz not null default now(),
  converted_at timestamptz,
  unique (referred_email)
);

create index if not exists referral_attributions_code_idx
  on referral_attributions (referral_code_id, status);
