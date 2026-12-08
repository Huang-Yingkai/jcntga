-- =========================================================
-- 008_receipts.sql  |  Private receipt storage
-- Files go to: receipts/<user id>/<file name>
-- =========================================================

alter table public.renewals
  add column if not exists receipt_path text;

-- Private bucket. Receipt files are not publicly accessible.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['application/pdf']
)
on conflict (id) do nothing;

-- Member views only receipts in their own folder
drop policy if exists "receipts: member reads own" on storage.objects;
create policy "receipts: member reads own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Admin views all receipts
drop policy if exists "receipts: admin reads all" on storage.objects;
create policy "receipts: admin reads all"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_admin());

-- No insert/update/delete policies: submitted receipts cannot be uploaded,
-- replaced or removed by members.

-- Block non-admin callers from setting receipt_path on insert or update.
-- NOT security definer on purpose: current_user must be the caller's role.
create or replace function public.protect_receipt_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      if new.receipt_path is not null then
        raise exception 'Only the admin can set or change receipt_path'
          using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.receipt_path is distinct from old.receipt_path then
        raise exception 'Only the admin can set or change receipt_path'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists renewals_protect_receipt_path on public.renewals;
create trigger renewals_protect_receipt_path
  before insert or update on public.renewals
  for each row execute function public.protect_receipt_path();