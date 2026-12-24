-- Employer-defined custom benefits (display only) and descriptions on uploaded policy documents.
create table if not exists company_custom_benefits (
  id serial primary key,
  company_id integer not null references companies(id),
  name text not null,
  category text not null default 'other',
  description text not null default '',
  employer_cost numeric(10, 2),
  employee_cost numeric(10, 2),
  eligibility_note text not null default '',
  link_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_custom_benefits_company_idx on company_custom_benefits (company_id);

alter table company_documents add column if not exists description text not null default '';
