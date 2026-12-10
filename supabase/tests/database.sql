\set ON_ERROR_STOP on
begin;
set local plpgsql.check_asserts = on;
-- These fixtures have no corresponding file bytes.
set local storage.allow_delete_query = true;

create function pg_temp.expect_error(statement text, expected_state text, expected_message text default null)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE % for %', expected_state, statement;
exception when others then
  if sqlstate <> expected_state or (expected_message is not null and sqlerrm <> expected_message) then
    raise;
  end if;
end;
$$;

insert into auth.users (id) values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003');

-- Fixed IDs are available to the fixture loader only.
insert into public.wishlists (id, owner_id, title, is_public) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Shared', true),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Private', false),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Other owner', false);
insert into public.gifts (id, wishlist_id, title, links) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Public gift', array['https://example.com']),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Private gift', '{}'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'Unreserved', '{}');

-- A broad policy for another integration must not restore move access.
create policy wishly_test_broad_update on storage.objects for update to authenticated using (true) with check (true);

set local role authenticated;
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
insert into public.wishlists (owner_id, title) values ('10000000-0000-0000-0000-000000000001', 'Owner insert');
insert into public.gifts (wishlist_id, title) values ('20000000-0000-0000-0000-000000000002', 'Owner insert');
update public.gifts set title = 'Edited' where id = '30000000-0000-0000-0000-000000000002';
insert into storage.objects (bucket_id, name) values
  ('gift-images', '20000000-0000-0000-0000-000000000001/aaaaaaaa-0000-0000-0000-000000000001.png'),
  ('gift-images', '20000000-0000-0000-0000-000000000002/aaaaaaaa-0000-0000-0000-000000000002.webp');

do $$
declare
  moved integer;
begin
  assert (select count(*) from public.wishlists) = 3;
  assert (select count(*) from public.gifts where title = 'Edited') = 1;
  assert (select count(*) from storage.objects where bucket_id = 'gift-images') = 2;
  perform pg_temp.expect_error($q$ update public.wishlists set owner_id = default $q$, '42501');
  perform pg_temp.expect_error($q$ update public.wishlists set id = default $q$, '42501');
  perform pg_temp.expect_error($q$ update public.gifts set id = default $q$, '42501');
  perform pg_temp.expect_error($q$ update public.gifts set links = array[null::text] $q$, '23514');
  perform pg_temp.expect_error($q$ update public.gifts set links = array[array['https://example.com']] $q$, '23514');
  perform pg_temp.expect_error($q$ update public.gifts set wishlist_id = '20000000-0000-0000-0000-000000000002' $q$, '42501');
  perform pg_temp.expect_error($q$ insert into public.wishlists (id, title) values ('20000000-0000-0000-0000-000000000009', 'Fake ID') $q$, '42501');
  perform pg_temp.expect_error($q$ insert into public.wishlists (owner_id, title) values ('10000000-0000-0000-0000-000000000003', 'Forged owner') $q$, '42501');
  perform pg_temp.expect_error($q$ insert into storage.objects (bucket_id, name) values ('gift-images', '20000000-0000-0000-0000-000000000001/subfolder/a.png') $q$, '42501');
  update storage.objects set name = '20000000-0000-0000-0000-000000000002/aaaaaaaa-0000-0000-0000-000000000003.png'
  where name = '20000000-0000-0000-0000-000000000001/aaaaaaaa-0000-0000-0000-000000000001.png';
  get diagnostics moved = row_count;
  assert moved = 0;
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000002","is_anonymous":false}';
do $$
begin
  assert (select count(*) from public.wishlists) = 1;
  assert (select count(*) from public.gifts) = 2;
  assert (select count(*) from storage.objects where bucket_id = 'gift-images') = 1;
  assert (select count(*) from public.reservation_status('20000000-0000-0000-0000-000000000001') where status = 'available') = 2;
  assert (select count(*) from public.reservation_status('20000000-0000-0000-0000-000000000002')) = 0;
  perform pg_temp.expect_error($q$ insert into public.gifts (wishlist_id, title) values ('20000000-0000-0000-0000-000000000001', 'Unauthorized') $q$, '42501');
  perform pg_temp.expect_error($q$ insert into storage.objects (bucket_id, name) values ('gift-images', '20000000-0000-0000-0000-000000000001/aaaaaaaa-0000-0000-0000-000000000009.png') $q$, '42501');
  perform pg_temp.expect_error($q$ select public.reserve_gift('30000000-0000-0000-0000-000000000002') $q$, '42501', 'Reservation unavailable');
  perform public.reserve_gift('30000000-0000-0000-0000-000000000001');
  perform public.reserve_gift('30000000-0000-0000-0000-000000000001');
  assert (select status from public.reservation_status('20000000-0000-0000-0000-000000000001') where gift_id = '30000000-0000-0000-0000-000000000001') = 'mine';
  perform pg_temp.expect_error($q$ select * from wishly_private.reservations $q$, '42501');
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000003","is_anonymous":false}';
do $$
begin
  assert (select status from public.reservation_status('20000000-0000-0000-0000-000000000001') where gift_id = '30000000-0000-0000-0000-000000000001') = 'taken';
  perform pg_temp.expect_error($q$ select public.reserve_gift('30000000-0000-0000-0000-000000000001') $q$, '23505', 'Gift already reserved');
  perform public.cancel_reservation('30000000-0000-0000-0000-000000000001');
  assert (select status from public.reservation_status('20000000-0000-0000-0000-000000000001') where gift_id = '30000000-0000-0000-0000-000000000001') = 'taken';
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
do $$
declare
  gift_id uuid;
begin
  assert (select count(*) from public.reservation_status('20000000-0000-0000-0000-000000000001')) = 0;
  assert (select count(*) from public.gifts where wishlist_id = '20000000-0000-0000-0000-000000000001') = 2;
  foreach gift_id in array array['30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000009']::uuid[] loop
    perform pg_temp.expect_error(format('select public.reserve_gift(%L)', gift_id), '42501', 'Reservation unavailable');
    perform public.cancel_reservation(gift_id);
  end loop;
  perform pg_temp.expect_error($q$ select * from wishly_private.reservations $q$, '42501');
end;
$$;

set local role anon;
set local request.jwt.claims to '{}';
do $$
begin
  assert (select count(*) from public.wishlists) = 1;
  assert (select count(*) from public.gifts) = 2;
  assert (select count(*) from storage.objects where bucket_id = 'gift-images') = 1;
  assert (
    select jsonb_object_agg(gift_id, status)
    from public.reservation_status('20000000-0000-0000-0000-000000000001')
  ) = '{"30000000-0000-0000-0000-000000000001":"taken","30000000-0000-0000-0000-000000000003":"available"}'::jsonb;
  assert not exists (select from public.reservation_status('20000000-0000-0000-0000-000000000002'));
  perform pg_temp.expect_error($q$ select * from public.my_reservations() $q$, '42501');
  perform pg_temp.expect_error($q$ select public.reserve_gift('30000000-0000-0000-0000-000000000001') $q$, '42501');
  perform pg_temp.expect_error($q$ select public.cancel_reservation('30000000-0000-0000-0000-000000000001') $q$, '42501');
  perform pg_temp.expect_error($q$ select * from wishly_private.reservations $q$, '42501');
end;
$$;

set local role authenticated;
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000002","is_anonymous":true}';
do $$
begin
  assert (select status from public.reservation_status('20000000-0000-0000-0000-000000000001') where gift_id = '30000000-0000-0000-0000-000000000001') = 'taken';
  assert not exists (select from public.my_reservations());
  perform pg_temp.expect_error($q$ select public.reserve_gift('30000000-0000-0000-0000-000000000001') $q$, '42501', 'Reservation unavailable');
  perform pg_temp.expect_error($q$ select public.cancel_reservation('30000000-0000-0000-0000-000000000001') $q$, '42501', 'Reservation unavailable');
  perform pg_temp.expect_error($q$ insert into public.wishlists (title) values ('Anonymous') $q$, '42501');
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000002","is_anonymous":false}';
select public.reserve_gift('30000000-0000-0000-0000-000000000003');
do $$
begin
  assert (
    select jsonb_agg(to_jsonb(r) order by r.gift_id) from public.my_reservations() r
  ) = '[
    {"gift_id":"30000000-0000-0000-0000-000000000001","gift_title":"Public gift","wishlist_id":"20000000-0000-0000-0000-000000000001","wishlist_title":"Shared"},
    {"gift_id":"30000000-0000-0000-0000-000000000003","gift_title":"Unreserved","wishlist_id":"20000000-0000-0000-0000-000000000001","wishlist_title":"Shared"}
  ]'::jsonb;
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000003","is_anonymous":false}';
do $$
begin
  assert not exists (select from public.my_reservations());
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
do $$
begin
  assert not exists (select from public.my_reservations());
end;
$$;
update public.wishlists set is_public = false where id = '20000000-0000-0000-0000-000000000001';
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000003","is_anonymous":false}';
select public.cancel_reservation('30000000-0000-0000-0000-000000000001');
do $$
begin
  assert not exists (select from public.my_reservations());
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000002","is_anonymous":false}';
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'gift-images') = 0;
  assert (select count(*) from public.reservation_status('20000000-0000-0000-0000-000000000001')) = 0;
  assert (
    select jsonb_agg(to_jsonb(r) order by r.gift_id) from public.my_reservations() r
  ) = '[
    {"gift_id":"30000000-0000-0000-0000-000000000001","gift_title":"Подарок скрыт","wishlist_id":null,"wishlist_title":"Закрытый список"},
    {"gift_id":"30000000-0000-0000-0000-000000000003","gift_title":"Подарок скрыт","wishlist_id":null,"wishlist_title":"Закрытый список"}
  ]'::jsonb;
end;
$$;
select public.cancel_reservation('30000000-0000-0000-0000-000000000001');
select public.cancel_reservation('30000000-0000-0000-0000-000000000001');
do $$
begin
  assert (select count(*) from public.my_reservations()) = 1;
  assert exists (select from public.my_reservations() where gift_id = '30000000-0000-0000-0000-000000000003');
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
update public.wishlists set is_public = true where id = '20000000-0000-0000-0000-000000000001';
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000002","is_anonymous":false}';
do $$
begin
  assert (select status from public.reservation_status('20000000-0000-0000-0000-000000000001') where gift_id = '30000000-0000-0000-0000-000000000001') = 'available';
  assert (select count(*) from public.my_reservations()) = 1;
  assert exists (
    select from public.my_reservations()
    where gift_id = '30000000-0000-0000-0000-000000000003' and gift_title = 'Unreserved' and wishlist_title = 'Shared'
  );
end;
$$;
select public.reserve_gift('30000000-0000-0000-0000-000000000001');

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
delete from storage.objects where name = '20000000-0000-0000-0000-000000000001/aaaaaaaa-0000-0000-0000-000000000001.png';
delete from public.wishlists where id = '20000000-0000-0000-0000-000000000001';
reset role;
do $$
begin
  assert not exists (select from public.gifts where wishlist_id = '20000000-0000-0000-0000-000000000001');
  assert not exists (select from wishly_private.reservations where gift_id = '30000000-0000-0000-0000-000000000001');
  assert not exists (select from storage.objects where name = '20000000-0000-0000-0000-000000000001/aaaaaaaa-0000-0000-0000-000000000001.png');
  assert not (select public from storage.buckets where id = 'gift-images');
  assert not exists (select from pg_publication_tables where schemaname = 'wishly_private' and pubname = 'supabase_realtime');
end;
$$;
rollback;
\echo Wishly database checks passed
