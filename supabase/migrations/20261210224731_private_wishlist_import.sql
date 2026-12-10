alter table public.gifts drop column priority;

update public.gifts
set comments = concat_ws(E'\n\n',
  nullif(comments, ''),
  case when btrim(description) <> '' then 'Описание: ' || description end,
  case when btrim(size) <> '' then 'Размер: ' || size end,
  case when btrim(color) <> '' then 'Цвет: ' || color end
)
where btrim(description) <> '' or btrim(size) <> '' or btrim(color) <> '';

create table wishly_private.wishlist_imports (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  -- Keep the token spent even if the wishlist or its owner is deleted.
  wishlist_id uuid
);
alter table wishly_private.wishlist_imports enable row level security;
revoke all on wishly_private.wishlist_imports from public, anon, authenticated;

insert into wishly_private.wishlist_imports (token_hash)
values (decode('e542953c74b464cbc3304f4aaf611b4ff7c14ebda77c9c0f11b4a6022c338b83', 'hex'));

create function wishly_private.redeem_wishlist_import(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  recipient_id uuid := wishly_private.permanent_user_id();
  provided_hash bytea;
  imported_list_id uuid;
begin
  if recipient_id is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Wishlist import unavailable' using errcode = '42501';
  end if;

  provided_hash := sha256(convert_to(p_token, 'UTF8'));
  select i.wishlist_id into imported_list_id
  from wishly_private.wishlist_imports i
  where i.token_hash = provided_hash
  for update;

  if not found then
    raise exception 'Wishlist import unavailable' using errcode = '42501';
  end if;

  if imported_list_id is not null then
    if exists (select 1 from public.wishlists w where w.id = imported_list_id and w.owner_id = recipient_id) then
      return imported_list_id;
    end if;
    raise exception 'Wishlist import unavailable' using errcode = '42501';
  end if;

  insert into public.wishlists (owner_id, title, is_public)
    values (recipient_id, '🎄 Мой вишлист на Новый год 2027', true)
    returning id into imported_list_id;

  insert into public.gifts (wishlist_id, title, price, links, created_at)
  select imported_list_id, gift.title, gift.price, array['https://www.ozon.ru/product/' || gift.ozon_id || '/'],
    now() + gift.position * interval '1 microsecond'
  from (values
    (1, 'Протеин', 1800, '2530599193'),
    (2, 'Цинк', 1600, '249284541'),
    (3, 'Магний', 1000, '720425754'),
    (4, 'Креатин', 1250, '1718464239'),
    (5, 'Red Bull', 1000, '1299978506'),
    (6, 'Коленные бинты', 1500, '1519376449')
  ) as gift(position, title, price, ozon_id);

  update wishly_private.wishlist_imports i set wishlist_id = imported_list_id
  where i.token_hash = provided_hash;
  return imported_list_id;
end;
$$;
revoke execute on function wishly_private.redeem_wishlist_import(text) from public, anon, authenticated;
grant execute on function wishly_private.redeem_wishlist_import(text) to authenticated;

create function public.import_wishlist(p_token text)
returns uuid
language sql security invoker set search_path = ''
return wishly_private.redeem_wishlist_import(p_token);
revoke execute on function public.import_wishlist(text) from public, anon, authenticated;
grant execute on function public.import_wishlist(text) to authenticated;
