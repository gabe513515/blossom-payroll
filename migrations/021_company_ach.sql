-- Company ACH origination details for the NACHA bank direct-deposit export.
alter table companies add column if not exists ein text not null default '';
alter table companies add column if not exists ach_bank_routing text not null default '';
alter table companies add column if not exists ach_bank_name text not null default '';
