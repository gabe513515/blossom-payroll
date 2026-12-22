alter table password_accounts
  add column if not exists company_confirmed boolean not null default false;

update password_accounts p
set company_confirmed = true
where p.email_verified = true
  and (
    exists (select 1 from employees e where lower(e.email) = p.email)
    or exists (select 1 from company_admins a where lower(a.email) = p.email)
    or exists (select 1 from company_invites i where lower(i.email) = p.email)
    or exists (select 1 from firm_members f where lower(f.email) = p.email)
  );
