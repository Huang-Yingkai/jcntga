-- Runs after rls_test.sql in the same psql session or against the same test fixture database.
begin;

create function pg_temp.assert_private(ok boolean, description text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception '%', description; end if;
end;
$$;
grant execute on function pg_temp.assert_private(boolean, text) to anon, authenticated;

select pg_temp.assert_private((select not public from storage.buckets where id = 'member-avatars'),
                              'Avatars must be in a private bucket');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
insert into public.member_bank_details values (auth.uid(), 'Test Bank', '0012');
insert into storage.objects (bucket_id, name) values ('member-avatars', auth.uid()::text || '/avatar');

update public.member_bank_details set account_last_four = '0034' where member_id = auth.uid();
update storage.objects set name = name where bucket_id = 'member-avatars';
select pg_temp.assert_private((select account_last_four = '0034' from public.member_bank_details),
                              'A member can read and update their bank entry');
select pg_temp.assert_private((select count(*) = 1 from storage.objects where bucket_id = 'member-avatars'),
                              'A member can read their own avatar');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
update public.member_bank_details set account_last_four = '8888';
delete from storage.objects where bucket_id = 'member-avatars';
select pg_temp.assert_private((select count(*) = 0 from public.member_bank_details),
                              'Another member cannot read a bank entry');
select pg_temp.assert_private((select count(*) = 0 from storage.objects where bucket_id = 'member-avatars'),
                              'Another member cannot read an avatar');

do $$
begin
  begin
    insert into storage.objects (bucket_id, name)
    values ('member-avatars', '00000000-0000-0000-0000-000000000001/avatar');
    raise exception 'Another member could upload over someone else''s avatar';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.member_bank_details values (auth.uid(), 'Test Bank', '1234567890');
    raise exception 'A full account number was accepted';
  exception when check_violation then null;
  end;
end;
$$;

set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.assert_private((select count(*) = 0 from public.member_bank_details),
                              'App admins cannot read another member''s bank entry');
select pg_temp.assert_private((select count(*) = 0 from storage.objects where bucket_id = 'member-avatars'),
                              'App admins cannot read another member''s avatar');

set local role anon;
select pg_temp.assert_private(not has_table_privilege(current_user, 'public.member_bank_details', 'SELECT'),
                              'Guests cannot read bank details');
select pg_temp.assert_private(not has_table_privilege(current_user, 'storage.objects', 'SELECT'),
                              'Guests cannot query private storage objects');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.assert_private((select account_last_four = '0034' from public.member_bank_details),
                              'Another member cannot change the bank entry');
select pg_temp.assert_private((select count(*) = 1 from storage.objects where bucket_id = 'member-avatars'),
                              'Another member cannot delete the avatar');
delete from storage.objects where bucket_id = 'member-avatars';
delete from public.member_bank_details where member_id = auth.uid();
select pg_temp.assert_private((select count(*) = 0 from storage.objects where bucket_id = 'member-avatars'),
                              'The owner can remove their avatar');
select pg_temp.assert_private((select count(*) = 0 from public.member_bank_details),
                              'The owner can remove their bank entry');
rollback;
\echo PASS: member avatar and bank privacy
