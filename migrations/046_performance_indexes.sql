-- Performance indexes for high-frequency payroll, timekeeping, scheduling, directory, and POS queries
create index if not exists pay_stubs_run_employee_idx on pay_stubs (pay_run_id, employee_id);
create index if not exists pay_runs_company_period_idx on pay_runs (company_id, period_end desc);
create index if not exists timesheets_employee_date_idx on timesheets (employee_id, work_date);
create index if not exists timesheets_status_date_idx on timesheets (status, work_date);
create index if not exists time_punches_company_employee_idx on time_punches (company_id, employee_id);
create index if not exists shifts_employee_date_idx on shifts (employee_id, shift_date);
create index if not exists shifts_department_date_idx on shifts (department_id, shift_date);
create index if not exists pos_sales_company_created_desc_idx on pos_sales (company_id, created_at desc);
create index if not exists employees_company_email_idx on employees (company_id, email);
create index if not exists pto_requests_company_status_idx on pto_requests (company_id, status);
