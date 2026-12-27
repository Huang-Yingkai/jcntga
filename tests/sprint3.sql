begin;
create function pg_temp.expect(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
end $$;

select pg_temp.expect(not has_table_privilege('anon','public.announcements','select')
  and not has_table_privilege('anon','public.member_expiry','select'), 'anonymous access');
select pg_temp.expect((select not public from storage.buckets where id='announcements'), 'private bucket');

set local timezone = 'Asia/Kuala_Lumpur';
update public.profiles set membership_expiry = current_date, phone = '+60123456789'
where id='00000000-0000-0000-0000-000000000001';
update public.profiles set membership_expiry = current_date - 1
where id='00000000-0000-0000-0000-000000000002';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect(exists(select from public.member_expiry where expiry_status='expired'
  and days_to_expiry=-1), 'yesterday');
insert into public.announcements(title,body,published_at,expires_at) values
('Draft','D',null,null), ('Live','L',now(),null),
('Future','F',now()+interval '1 day',null), ('Past','P',now()-interval '1 day',now());
insert into storage.objects(bucket_id,name)
select 'announcements', id::text || '/notice.pdf' from public.announcements;
select pg_temp.expect((select count(*)=4 from storage.objects where bucket_id='announcements'), 'admin files');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.expect((select count(*)=1 and bool_and(phone='+60123456789' and
  expiry_status='expiring_soon' and days_to_expiry=0) from public.member_expiry), 'own phone and expiry today');
select pg_temp.expect((select count(*)=1 and min(title)='Live' from public.announcements), 'published only');
select pg_temp.expect((select count(*)=1 from storage.objects where bucket_id='announcements'), 'published files');
do $$
begin
  begin
    insert into public.announcements(title,body) values ('Invalid','Invalid');
    raise exception 'member posted';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects(bucket_id,name)
      select 'announcements', id::text || '/member.png' from public.announcements;
    raise exception 'member uploaded';
  exception when insufficient_privilege then null; end;
  delete from public.announcements;
  if found then raise exception 'member deleted'; end if;
  update storage.objects set name='changed' where bucket_id='announcements';
  if found then raise exception 'member edited file'; end if;
end $$;
rollback;
