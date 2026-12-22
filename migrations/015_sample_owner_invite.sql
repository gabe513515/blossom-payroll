insert into company_invites (company_id, email, role, invited_by)
values (1, 'owner@sample-employer.example', 'admin', 'user:dev')
on conflict (company_id, email) do nothing;
