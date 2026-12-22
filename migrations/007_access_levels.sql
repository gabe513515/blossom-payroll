alter table employees add column if not exists access_level text not null default 'staff';
alter table employees drop constraint if exists employees_access_level_check;
alter table employees add constraint employees_access_level_check check (access_level in ('manager', 'staff'));

update employees
set access_level = case when id in (1, 2) then 'manager' else 'staff' end;
