-- Employee timesheet approve/deny recorded on every self-service clock-in.
create table if not exists timesheet_clock_reviews (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  period_start date not null,
  period_end date not null,
  status text not null,
  denial_reason text not null default '',
  responded_at timestamptz not null default now()
);

create index if not exists timesheet_clock_reviews_employee_idx
  on timesheet_clock_reviews (company_id, employee_id, period_start, period_end, id desc);
