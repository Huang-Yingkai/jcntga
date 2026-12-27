create view public.member_expiry with (security_invoker = true) as
with dates as (
  select (now() at time zone 'Asia/Kuala_Lumpur')::date as today
)
select p.*, membership_expiry - today as days_to_expiry,
  case
    when membership_expiry is null then 'unknown'
    when membership_expiry < today then 'expired'
    when membership_expiry <= today + 30 then 'expiring_soon'
    else 'valid'
  end as expiry_status
from public.profiles p cross join dates
where role = 'member';

revoke all on public.member_expiry from public, anon, authenticated;
grant select on public.member_expiry to authenticated;
