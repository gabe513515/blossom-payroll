-- Persisted employee alerts for schedule changes.
create table if not exists employee_alerts (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  from_name text not null default 'System',
  subject text not null default 'Employee Schedule Change',
  alert_type text not null default 'Alert',
  detail text not null,
  read_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists employee_alerts_employee_idx
  on employee_alerts (company_id, employee_id, created_at desc);
