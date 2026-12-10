create or replace function public.reservation_status(p_list_id uuid)
returns table (gift_id uuid, status text)
language sql stable security definer set search_path = ''
as $$
  select g.id,
    case when r.gift_id is null then 'available'
         when r.reserver_id = (select wishly_private.permanent_user_id()) then 'mine'
         else 'taken' end
  from public.wishlists w
  join public.gifts g on g.wishlist_id = w.id
  left join wishly_private.reservations r on r.gift_id = g.id
  where w.id = p_list_id and w.is_public and w.owner_id is distinct from (select auth.uid());
$$;

grant execute on function public.reservation_status(uuid) to anon;

create or replace function public.cancel_reservation(p_gift_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  viewer_id uuid := wishly_private.permanent_user_id();
begin
  if viewer_id is null then
    raise exception 'Reservation unavailable' using errcode = '42501';
  end if;

  delete from wishly_private.reservations r
  using public.gifts g, public.wishlists w
  where r.gift_id = p_gift_id and r.reserver_id = viewer_id
    and g.id = r.gift_id and w.id = g.wishlist_id and w.owner_id <> viewer_id;
end;
$$;

create function public.my_reservations()
returns table (gift_id uuid, gift_title text, wishlist_id uuid, wishlist_title text)
language sql stable security definer set search_path = ''
as $$
  select r.gift_id,
    case when w.is_public then g.title else 'Подарок скрыт' end,
    case when w.is_public then w.id end,
    case when w.is_public then w.title else 'Закрытый список' end
  from wishly_private.reservations r
  join public.gifts g on g.id = r.gift_id
  join public.wishlists w on w.id = g.wishlist_id
  where r.reserver_id = (select wishly_private.permanent_user_id())
    and w.owner_id <> r.reserver_id;
$$;

revoke execute on function public.my_reservations() from public, anon, authenticated;
grant execute on function public.my_reservations() to authenticated;
