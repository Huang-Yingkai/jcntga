begin;

-- Repair projects where the columns were renamed without updating the functions.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'guide_license_no'
  ) then
    alter table public.profiles rename column guide_license_no to tg_num;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'receipts' and column_name = 'guide_license_no'
  ) then
    alter table public.receipts rename column guide_license_no to tg_num;
  end if;
end;
$$;

create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.role is distinct from old.role
    or new.membership_status is distinct from old.membership_status
    or new.membership_expiry is distinct from old.membership_expiry
    or new.tg_num is distinct from old.tg_num
    or new.id is distinct from old.id then
      raise exception 'Only the admin can change protected profile fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.prepare_official_receipt(p_renewal_id uuid, p_actor_id uuid)
returns public.receipts
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.renewals;
  p public.profiles;
  receipt public.receipts;
  serial text;
  reference text;
begin
  select * into r from public.renewals
   where id = p_renewal_id
     and (member_id = p_actor_id or exists (
       select 1 from public.profiles where id = p_actor_id and role = 'admin'
     ))
   for update;
  if not found then
    raise exception 'Renewal not found' using errcode = 'P0002';
  end if;
  if r.status <> 'approved' then
    raise exception 'A receipt requires an approved renewal' using errcode = '22023';
  end if;
  if r.reviewed_at is null then
    raise exception 'This renewal is missing its approval date' using errcode = '23514';
  end if;

  select * into receipt from public.receipts where renewal_id = r.id;
  if found then
    if receipt.user_id <> r.member_id then
      raise exception 'Renewal ownership changed' using errcode = 'P0002';
    end if;
    if receipt.payer_name is null then
      update public.receipts
      set payer_name = (
        select nullif(btrim(full_name), '') from public.profiles where id = r.member_id
      )
      where renewal_id = r.id
      returning * into receipt;
    end if;
    return receipt;
  end if;

  select * into p from public.profiles where id = r.member_id;
  serial := nextval('public.receipt_number_seq'::regclass)::text;
  reference := 'JCNTGA-RCP-' || to_char(r.reviewed_at at time zone 'Asia/Kuala_Lumpur', 'YYYYMMDD')
               || '-' || lpad(serial, greatest(4, length(serial)), '0');

  insert into public.receipts (
    renewal_id, user_id, receipt_number, storage_path, payer_name,
    tg_num, years, amount_rm, approved_at
  ) values (
    r.id, r.member_id, reference, r.member_id::text || '/' || reference || '.pdf',
    nullif(btrim(p.full_name), ''), p.tg_num, r.years, r.amount_rm, r.reviewed_at
  )
  returning * into receipt;
  return receipt;
end;
$$;

commit;
