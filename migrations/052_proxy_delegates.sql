-- Admin-controlled proxy grants and audited become-another-user sessions.
create table if not exists proxy_grants (
  id serial primary key,
  company_id integer not null references companies(id),
  actor_employee_id integer not null references employees(id),
  target_employee_id integer not null references employees(id),
  scope_note text not null default '',
  active boolean not null default true,
  created_by_sub text not null default '',
  created_by_email text not null default '',
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (company_id, actor_employee_id, target_employee_id)
);

create index if not exists proxy_grants_actor_idx
  on proxy_grants (company_id, actor_employee_id, active);

-- Demo grant so a staff member can be authorized to act as a manager.
insert into proxy_grants (
  company_id, actor_employee_id, target_employee_id, scope_note, active, created_by_sub, created_by_email
)
select 1, 5, 2, 'Edit timesheets and review pay-period coverage on the manager''s behalf.', true, 'seed', 'dev@example.com'
where exists (select 1 from employees where id = 5 and company_id = 1)
  and exists (select 1 from employees where id = 2 and company_id = 1)
  and not exists (
    select 1 from proxy_grants where company_id = 1 and actor_employee_id = 5 and target_employee_id = 2
  );
