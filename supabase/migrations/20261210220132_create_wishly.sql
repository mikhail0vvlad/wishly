create schema wishly_private;
revoke all on schema wishly_private from public, anon, authenticated;

create table public.wishlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);
create index wishlists_owner_id_idx on public.wishlists (owner_id);

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  wishlist_id uuid not null references public.wishlists (id) on delete cascade,
  title text not null,
  description text not null default '',
  price numeric check (price >= 0 and price < 'Infinity'::numeric),
  image_url text not null default '',
  category text not null default '',
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  size text not null default '',
  color text not null default '',
  comments text not null default '',
  links text[] not null default '{}' check (
    case when coalesce(array_ndims(links), 1) = 1 then array_position(links, null::text) is null else false end
  ),
  created_at timestamptz not null default now()
);
create index gifts_wishlist_id_idx on public.gifts (wishlist_id);

create table wishly_private.reservations (
  gift_id uuid primary key references public.gifts (id) on delete cascade,
  reserver_id uuid not null references auth.users (id) on delete cascade
);
create index reservations_reserver_id_idx on wishly_private.reservations (reserver_id);

alter table public.wishlists enable row level security;
alter table public.gifts enable row level security;
alter table wishly_private.reservations enable row level security;
revoke all on public.wishlists, public.gifts, wishly_private.reservations from public, anon, authenticated;

grant select on public.wishlists, public.gifts to anon, authenticated;
grant delete on public.wishlists, public.gifts to authenticated;
-- Generate resource IDs on the server and make ownership, parent and creation time immutable to clients.
grant insert (owner_id, title, description, is_public) on public.wishlists to authenticated;
grant update (title, description, is_public) on public.wishlists to authenticated;
grant insert (wishlist_id, title, description, price, image_url, category, priority, size, color, comments, links)
  on public.gifts to authenticated;
grant update (title, description, price, image_url, category, priority, size, color, comments, links)
  on public.gifts to authenticated;

create function wishly_private.permanent_user_id()
returns uuid
language sql stable set search_path = ''
as $$
  select case when auth.jwt() -> 'is_anonymous' = 'false'::jsonb then auth.uid() end;
$$;
revoke execute on function wishly_private.permanent_user_id() from public, anon, authenticated;
grant execute on function wishly_private.permanent_user_id() to anon, authenticated;

create policy wishlists_read on public.wishlists for select to anon, authenticated
  using (is_public or owner_id = (select wishly_private.permanent_user_id()));
create policy wishlists_insert on public.wishlists for insert to authenticated
  with check (owner_id = (select wishly_private.permanent_user_id()));
create policy wishlists_update on public.wishlists for update to authenticated
  using (owner_id = (select wishly_private.permanent_user_id()))
  with check (owner_id = (select wishly_private.permanent_user_id()));
create policy wishlists_delete on public.wishlists for delete to authenticated
  using (owner_id = (select wishly_private.permanent_user_id()));

-- The parent lookup runs under the caller's wishlist RLS.
create policy gifts_read on public.gifts for select to anon, authenticated
  using (exists (select 1 from public.wishlists w where w.id = wishlist_id));
create policy gifts_owner_write on public.gifts for all to authenticated
  using (exists (
    select 1 from public.wishlists w where w.id = wishlist_id and w.owner_id = (select wishly_private.permanent_user_id())
  ))
  with check (exists (
    select 1 from public.wishlists w where w.id = wishlist_id and w.owner_id = (select wishly_private.permanent_user_id())
  ));

create function public.reservation_status(p_list_id uuid)
returns table (gift_id uuid, status text)
language sql stable security definer set search_path = ''
as $$
  select g.id,
    case when r.gift_id is null then 'available'
         when r.reserver_id = viewer.id then 'mine'
         else 'taken' end
  from public.wishlists w
  join public.gifts g on g.wishlist_id = w.id
  cross join (select wishly_private.permanent_user_id() as id) viewer
  left join wishly_private.reservations r on r.gift_id = g.id
  where w.id = p_list_id and w.is_public and w.owner_id <> viewer.id;
$$;

create function wishly_private.lock_reservable_gift(p_gift_id uuid)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  viewer_id uuid := wishly_private.permanent_user_id();
  list_id uuid;
begin
  if viewer_id is not null then
    -- Keep visibility and gift existence stable through the reservation write.
    select w.id into list_id
    from public.wishlists w
    where w.id = (select g.wishlist_id from public.gifts g where g.id = p_gift_id)
      and w.is_public and w.owner_id <> viewer_id
    for share;

    if found then
      perform 1 from public.gifts g where g.id = p_gift_id and g.wishlist_id = list_id for key share;
      if found then
        return viewer_id;
      end if;
    end if;
  end if;
  raise exception 'Reservation unavailable' using errcode = '42501';
end;
$$;
revoke execute on function wishly_private.lock_reservable_gift(uuid) from public, anon, authenticated;

create function public.reserve_gift(p_gift_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  viewer_id uuid := wishly_private.lock_reservable_gift(p_gift_id);
begin
  insert into wishly_private.reservations as r (gift_id, reserver_id)
    values (p_gift_id, viewer_id)
    on conflict (gift_id) do update set reserver_id = excluded.reserver_id
    where r.reserver_id = excluded.reserver_id;
  if not found then
    raise exception 'Gift already reserved' using errcode = '23505';
  end if;
end;
$$;

create function public.cancel_reservation(p_gift_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  viewer_id uuid := wishly_private.lock_reservable_gift(p_gift_id);
begin
  delete from wishly_private.reservations r where r.gift_id = p_gift_id and r.reserver_id = viewer_id;
end;
$$;

revoke execute on function public.reservation_status(uuid), public.reserve_gift(uuid), public.cancel_reservation(uuid)
  from public, anon, authenticated;
grant execute on function public.reservation_status(uuid), public.reserve_gift(uuid), public.cancel_reservation(uuid)
  to authenticated;

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('gift-images', 'gift-images', false, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

create function wishly_private.image_list_id(object_name text)
returns uuid
language sql immutable strict set search_path = ''
as $$
  select case
    when object_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|png|webp|gif|avif)$'
    then split_part(object_name, '/', 1)::uuid
  end;
$$;
revoke execute on function wishly_private.image_list_id(text) from public, anon, authenticated;
grant execute on function wishly_private.image_list_id(text) to anon, authenticated;

create policy gift_images_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'gift-images' and exists (
    select 1 from public.wishlists w where w.id = wishly_private.image_list_id(name)
  ));
create policy gift_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gift-images' and exists (
    select 1 from public.wishlists w
    where w.id = wishly_private.image_list_id(name) and w.owner_id = (select wishly_private.permanent_user_id())
  ));
create policy gift_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gift-images' and exists (
    select 1 from public.wishlists w
    where w.id = wishly_private.image_list_id(name) and w.owner_id = (select wishly_private.permanent_user_id())
  ));
-- Upload a replacement at a new path. Forbid moves even if another bucket has an UPDATE policy.
create policy gift_images_no_update on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'gift-images')
  with check (bucket_id <> 'gift-images');
