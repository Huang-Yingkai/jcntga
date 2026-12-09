-- One private portrait per member, with a fixed path for safe replacement.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-avatars', 'member-avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "avatars: read own"
  on storage.objects for select to authenticated
  using (bucket_id = 'member-avatars' and name = auth.uid()::text || '/avatar');

create policy "avatars: upload own"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'member-avatars' and name = auth.uid()::text || '/avatar');

create policy "avatars: replace own"
  on storage.objects for update to authenticated
  using (bucket_id = 'member-avatars' and name = auth.uid()::text || '/avatar')
  with check (bucket_id = 'member-avatars' and name = auth.uid()::text || '/avatar');

create policy "avatars: remove own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'member-avatars' and name = auth.uid()::text || '/avatar');

-- Keep bank details out of the profiles table that the member directory reads.
create table public.member_bank_details (
  member_id uuid primary key references public.profiles (id) on delete cascade,
  bank_name text not null check (char_length(btrim(bank_name)) between 1 and 80),
  account_last_four text not null check (account_last_four ~ '^[0-9]{4}$')
);

alter table public.member_bank_details enable row level security;
revoke all on public.member_bank_details from public, anon, authenticated;
grant select, insert, update, delete on public.member_bank_details to authenticated;

create policy "bank details: member manages own"
  on public.member_bank_details for all to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());
