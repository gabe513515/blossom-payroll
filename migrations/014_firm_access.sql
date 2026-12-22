create table if not exists firm_members (
  sub text primary key,
  email text not null default ''
);

create table if not exists company_specialists (
  company_id integer not null references companies(id),
  sub text not null,
  primary key (company_id, sub)
);

create table if not exists firm_active_company (
  sub text primary key,
  company_id integer not null references companies(id)
);

create table if not exists company_invites (
  id serial primary key,
  company_id integer not null references companies(id),
  email text not null,
  role text not null check (role in ('admin', 'manager', 'employee')),
  invited_by text not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, email)
);

insert into firm_members (sub, email)
values ('user:dev', 'dev@example.com')
on conflict (sub) do nothing;

insert into company_specialists (company_id, sub)
values (1, 'user:dev')
on conflict do nothing;

insert into firm_active_company (sub, company_id)
values ('user:dev', 1)
on conflict (sub) do nothing;
