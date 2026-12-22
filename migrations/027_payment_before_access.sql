-- New companies stay unpaid until Stripe checkout succeeds.
-- Existing companies keep access so current customers are not locked out overnight.

alter table companies add column if not exists billing_exempt boolean not null default false;

update companies
set billing_exempt = true
where billing_exempt = false
  and (subscription_status is null or subscription_status = '');

update companies
set subscription_status = 'pending_payment'
where billing_exempt = false
  and (subscription_status is null or subscription_status = '');
