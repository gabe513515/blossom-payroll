-- Timesheet authorization states used by the Maintenance timesheet manager.
alter table timesheets add column if not exists authorization_status text not null default 'pending';

update timesheets
set authorization_status = case
  when status = 'approved' then 'authorized'
  when status = 'flagged' then 'rejected'
  else 'pending'
end
where authorization_status = 'pending';

create table if not exists timesheet_day_flags (
  id serial primary key,
  company_id integer not null references companies(id),
  employee_id integer not null references employees(id),
  work_date date not null,
  absent boolean not null default false,
  comment text not null default '',
  updated_by_sub text not null default '',
  updated_by_email text not null default '',
  updated_at timestamptz not null default now(),
  unique (company_id, employee_id, work_date)
);
