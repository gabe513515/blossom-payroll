-- 1099-NEC contractor support and mid-year prior YTD switcher
alter table employees add column if not exists worker_type text not null default 'w2';
alter table employees drop constraint if exists employees_worker_type_check;
alter table employees add constraint employees_worker_type_check
  check (worker_type in ('w2', '1099'));

alter table employees add column if not exists prior_ytd_year integer;
alter table employees add column if not exists prior_ytd_gross numeric(12, 2) not null default 0;
alter table employees add column if not exists prior_ytd_ss_wages numeric(12, 2) not null default 0;
alter table employees add column if not exists prior_ytd_futa_wages numeric(12, 2) not null default 0;
alter table employees add column if not exists prior_ytd_fed_withholding numeric(12, 2) not null default 0;
alter table employees add column if not exists prior_ytd_state_withholding numeric(12, 2) not null default 0;
