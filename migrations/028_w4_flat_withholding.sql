-- IRS bracket withholding is the default. A flat withholding_rate applies only
-- when an employer explicitly enables the override. Existing pay stubs stay as stored.

alter table employees add column if not exists flat_withholding_override boolean not null default false;
