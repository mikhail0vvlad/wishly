\set ON_ERROR_STOP on
begin;
set local plpgsql.check_asserts = on;

create function pg_temp.expect_import_denied(token text)
returns void language plpgsql as $$
begin
  perform public.import_wishlist(token);
  raise exception 'Expected import to be denied';
exception when insufficient_privilege then
  null;
end;
$$;

insert into auth.users (id) values
  ('10000000-0000-0000-0010-000000000001'),
  ('10000000-0000-0000-0010-000000000002');
insert into wishly_private.wishlist_imports (token_hash)
values (sha256(convert_to(repeat('a', 64), 'UTF8')));

set local role anon;
select pg_temp.expect_import_denied(repeat('a', 64));
do $$
begin
  assert not exists (select 1 from public.wishlists where owner_id = '10000000-0000-0000-0010-000000000001');
end;
$$;
set local role authenticated;
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0010-000000000001","is_anonymous":true}';
select pg_temp.expect_import_denied(repeat('a', 64));
set local request.jwt.claims to '{"sub":"10000000-0000-0000-0010-000000000001","is_anonymous":false}';
select pg_temp.expect_import_denied(repeat('b', 64));
select pg_temp.expect_import_denied(null);
reset role;

-- Force the gift insert to fail after creating the wishlist.
alter table public.gifts add constraint import_test_rollback check (title <> 'Коленные бинты');
set local role authenticated;
do $$
begin
  perform public.import_wishlist(repeat('a', 64));
  raise exception 'Expected gift insert to fail';
exception when check_violation then
  assert not exists (select 1 from public.wishlists where owner_id = auth.uid());
end;
$$;
reset role;
alter table public.gifts drop constraint import_test_rollback;

set local role authenticated;
do $$
declare
  list_id uuid := public.import_wishlist(repeat('a', 64));
begin
  assert list_id is not null;
  assert (select owner_id = auth.uid() and title = '🎄 Мой вишлист на Новый год 2027' and is_public
          from public.wishlists where id = list_id);
  assert (select array_agg(title || ':' || price || ':' || links[1] order by created_at)
          from public.gifts where wishlist_id = list_id) = array[
    'Протеин:1800:https://www.ozon.ru/product/2530599193/',
    'Цинк:1600:https://www.ozon.ru/product/249284541/',
    'Магний:1000:https://www.ozon.ru/product/720425754/',
    'Креатин:1250:https://www.ozon.ru/product/1718464239/',
    'Red Bull:1000:https://www.ozon.ru/product/1299978506/',
    'Коленные бинты:1500:https://www.ozon.ru/product/1519376449/'
  ];
  assert (select count(distinct created_at) from public.gifts where wishlist_id = list_id) = 6;
  assert public.import_wishlist(repeat('a', 64)) = list_id;
  assert (select count(*) from public.wishlists where owner_id = auth.uid()) = 1;
  assert not has_schema_privilege('wishly_private', 'USAGE');
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0010-000000000002","is_anonymous":false}';
select pg_temp.expect_import_denied(repeat('a', 64));
do $$
begin
  assert (select count(*) from public.wishlists where owner_id = '10000000-0000-0000-0010-000000000001') = 1;
  assert not exists (select 1 from public.wishlists where owner_id = auth.uid());
end;
$$;

set local request.jwt.claims to '{"sub":"10000000-0000-0000-0010-000000000001","is_anonymous":false}';
delete from public.wishlists where title = '🎄 Мой вишлист на Новый год 2027' and owner_id = auth.uid();
select pg_temp.expect_import_denied(repeat('a', 64));

rollback;
