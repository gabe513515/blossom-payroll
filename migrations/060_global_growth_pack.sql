-- Global-Scale Growth Pack (PR #59): International Contractors (W-8BEN/W-8BEN-E),
-- Multi-Currency Contractor Invoices, and Bookkeeper/CPA Partner Referrals.

create table if not exists international_contractors (
  id serial primary key,
  company_id integer not null references companies(id) on delete cascade,
  full_name text not null,
  entity_name text not null default '',
  email text not null default '',
  country_code text not null,
  tax_residency_country text not null,
  form_type text not null default 'W-8BEN',
  foreign_tin_encrypted text not null default '',
  foreign_tin_last4 text not null default '',
  treaty_country text not null default '',
  treaty_article text not null default '',
  withholding_rate numeric(5, 2) not null default 0,
  payout_currency text not null default 'USD',
  swift_bic_encrypted text not null default '',
  swift_bic_last4 text not null default '',
  iban_or_account_encrypted text not null default '',
  iban_or_account_last4 text not null default '',
  w8_signed_by text not null default '',
  w8_signed_at timestamptz,
  w8_expires_on date,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists intl_contractors_company_idx
  on international_contractors (company_id, status);

create table if not exists international_contractor_invoices (
  id serial primary key,
  company_id integer not null references companies(id) on delete cascade,
  contractor_id integer not null references international_contractors(id) on delete cascade,
  invoice_number text not null,
  description text not null default '',
  service_period_start date,
  service_period_end date,
  currency text not null default 'USD',
  amount_foreign numeric(12, 2) not null,
  fx_rate_to_usd numeric(12, 6) not null default 1,
  amount_usd numeric(12, 2) not null,
  status text not null default 'submitted',
  submitted_at timestamptz not null default now(),
  approved_by text not null default '',
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists intl_invoices_company_idx
  on international_contractor_invoices (company_id, status);

create table if not exists partner_referrals (
  id serial primary key,
  firm_sub text not null,
  client_name text not null,
  contact_email text not null default '',
  employee_estimate integer not null default 10,
  current_provider text not null default '',
  stage text not null default 'invited',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists partner_referrals_firm_idx
  on partner_referrals (firm_sub, id desc);
