create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  body text not null check (btrim(body) <> ''),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  expires_at timestamptz check (expires_at > published_at)
);
alter table public.announcements enable row level security;
revoke all on public.announcements from public, anon, authenticated;
grant select, delete, insert (title, body, published_at, expires_at),
  update (title, body, published_at, expires_at) on public.announcements to authenticated;

create policy announcement_admin on public.announcements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy announcement_reader on public.announcements for select to authenticated
  using (published_at <= now() and (expires_at is null or expires_at > now()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('announcements', 'announcements', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png']);

-- List attachments under <announcement UUID>/, inheriting the parent row's visibility.
create policy announcement_files_read on storage.objects for select to authenticated
  using (bucket_id = 'announcements' and exists (
    select 1 from public.announcements a where a.id::text = (storage.foldername(name))[1]
  ));
create policy announcement_files_admin on storage.objects for all to authenticated
  using (bucket_id = 'announcements' and public.is_admin())
  with check (bucket_id = 'announcements' and public.is_admin() and exists (
    select 1 from public.announcements a where a.id::text = (storage.foldername(name))[1]
  ));
