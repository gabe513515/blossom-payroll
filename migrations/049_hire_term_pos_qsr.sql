-- Hire/term lifecycle and quick-service POS: order types, kitchen display bump queue, staff clock PINs.
alter table pos_sales add column if not exists order_type text not null default 'counter';
alter table pos_sales drop constraint if exists pos_sales_order_type_check;
alter table pos_sales add constraint pos_sales_order_type_check
  check (order_type in ('counter', 'dine_in', 'takeout', 'drive_thru'));

alter table pos_sales add column if not exists kitchen_status text not null default 'queued';
alter table pos_sales drop constraint if exists pos_sales_kitchen_status_check;
alter table pos_sales add constraint pos_sales_kitchen_status_check
  check (kitchen_status in ('queued', 'bumped'));
alter table pos_sales add column if not exists kitchen_bumped_at timestamptz;

alter table pos_sales add column if not exists cashier_employee_id integer;
create index if not exists pos_sales_company_kitchen_idx on pos_sales (company_id, kitchen_status);

alter table employees add column if not exists clock_pin_hash text not null default '';
alter table employees add column if not exists clock_pin_lookup text not null default '';
create index if not exists employees_company_pin_idx on employees (company_id, clock_pin_lookup);
