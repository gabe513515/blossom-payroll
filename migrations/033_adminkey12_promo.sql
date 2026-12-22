-- Founder complimentary promo: 100% off, forever, unlocks payroll without a card charge.
-- Idempotent so Render builds can re-run migrations safely.

insert into promo_codes (code, percent_off, duration, active, note)
values ('ADMINKEY12', 100, 'forever', true, 'Founder complimentary full-access promo code')
on conflict (code) do update set
  percent_off = excluded.percent_off,
  duration = excluded.duration,
  active = excluded.active,
  note = excluded.note;
