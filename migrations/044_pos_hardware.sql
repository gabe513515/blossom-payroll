-- POS hardware settings: Stripe Terminal reader, thermal receipt width, and cash drawer
alter table companies add column if not exists stripe_terminal_location_id text;
alter table companies add column if not exists stripe_terminal_reader_id text;
alter table companies add column if not exists stripe_terminal_reader_label text;
alter table companies add column if not exists receipt_paper_width text not null default '80mm';
alter table companies drop constraint if exists companies_receipt_paper_width_check;
alter table companies add constraint companies_receipt_paper_width_check
  check (receipt_paper_width in ('80mm', '58mm'));
alter table companies add column if not exists auto_open_cash_drawer boolean not null default false;
