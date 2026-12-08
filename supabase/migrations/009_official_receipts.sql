-- US05 runs after the Digital Vault's private receipt storage migration.
alter table public.profiles
  add column guide_license_no text check (
    guide_license_no is null or char_length(btrim(guide_license_no)) between 1 and 80
  );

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
    or new.guide_license_no is distinct from old.guide_license_no
    or new.id is distinct from old.id then
      raise exception 'Only the admin can change protected profile fields'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create sequence public.receipt_number_seq as bigint;
revoke all on sequence public.receipt_number_seq from public, anon, authenticated;

create table public.receipts (
  renewal_id uuid primary key references public.renewals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  receipt_number text not null unique,
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  payer_name text,
  guide_license_no text,
  years smallint not null check (years between 1 and 3),
  amount_rm numeric(8,2) not null,
  approved_at timestamptz not null,
  check (ready_at is null or payer_name is not null)
);

create index receipts_user_created_idx on public.receipts (user_id, created_at desc)
  where ready_at is not null;

alter table public.receipts enable row level security;
revoke all on public.receipts from public, anon, authenticated;
grant select on public.receipts to authenticated, service_role;
grant update (ready_at) on public.receipts to service_role;

create policy "receipts: members read own and admins read published"
  on public.receipts for select to authenticated
  using (ready_at is not null and (user_id = auth.uid() or public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('official-receipts', 'official-receipts', false, 5242880, array['application/pdf']);

create policy "official receipts: read published files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'official-receipts'
    and exists (
      select 1 from public.receipts r
      where r.storage_path = storage.objects.name and r.ready_at is not null
    )
  );

-- Also called by approve_renewal under its database owner's privileges.
-- Only the Edge Function may supply an actor ID over the API.
create function public.prepare_official_receipt(p_renewal_id uuid, p_actor_id uuid)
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
    guide_license_no, years, amount_rm, approved_at
  ) values (
    r.id, r.member_id, reference, r.member_id::text || '/' || reference || '.pdf',
    nullif(btrim(p.full_name), ''), p.guide_license_no, r.years, r.amount_rm, r.reviewed_at
  )
  returning * into receipt;
  return receipt;
end;
$$;

revoke execute on function public.prepare_official_receipt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prepare_official_receipt(uuid, uuid) to service_role;

create or replace function public.approve_renewal(p_renewal_id uuid)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.renewals;
  p public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can approve renewals' using errcode = '42501';
  end if;

  select * into r from public.renewals where id = p_renewal_id for update;
  if not found then
    raise exception 'Renewal not found';
  end if;
  if r.status <> 'pending' then
    raise exception 'Renewal has already been %', r.status;
  end if;

  update public.renewals
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
   where id = r.id;

  update public.profiles
     set membership_status = 'active',
         membership_expiry = greatest(coalesce(membership_expiry, current_date), current_date)
                             + make_interval(years => r.years)
   where id = r.member_id
  returning * into p;

  perform public.prepare_official_receipt(r.id, auth.uid());
  return p;
end;
$$;
