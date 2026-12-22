create table departments (
  id serial primary key,
  name text not null unique,
  color text not null,
  sort_order integer not null
);

create table employees (
  id serial primary key,
  first_name text not null,
  last_name text not null,
  role text not null,
  department_id integer not null references departments(id),
  pay_rate numeric(8, 2) not null,
  phone text not null,
  email text not null unique,
  hire_date date not null,
  status text not null check (status in ('active', 'on_leave', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table shifts (
  id serial primary key,
  employee_id integer not null references employees(id),
  department_id integer not null references departments(id),
  shift_date date not null,
  start_time time not null,
  end_time time not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);

create table timesheets (
  id serial primary key,
  employee_id integer not null references employees(id),
  work_date date not null,
  clock_in time not null,
  clock_out time not null,
  break_minutes integer not null default 30 check (break_minutes >= 0 and break_minutes <= 240),
  status text not null check (status in ('pending', 'approved', 'flagged')),
  manager_note text not null default '',
  shift_id integer references shifts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (clock_out > clock_in)
);

create table policies (
  id serial primary key,
  title text not null,
  category text not null,
  summary text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shifts_date_idx on shifts (shift_date);
create index shifts_employee_idx on shifts (employee_id);
create index timesheets_date_idx on timesheets (work_date);
create index timesheets_employee_idx on timesheets (employee_id);
create index employees_department_idx on employees (department_id);
create index policies_category_idx on policies (category);
