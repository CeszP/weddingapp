-- Invitado: al cambiar su nombre se actualizan las fotos que ya subió desde ese celular,
-- para que la galería y el ranking del juego de espías muestren el nombre nuevo.
create function rename_day_guest(p_token uuid, p_guest_key uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(length(trim(p_name)), 0) = 0 then
    raise exception 'name_required';
  end if;
  update wedding_photos p set guest_name = left(trim(p_name), 60)
  from weddings w
  where w.day_token = p_token and p.wedding_id = w.id and p.guest_key = p_guest_key;
end $$;

revoke execute on function rename_day_guest(uuid, uuid, text) from public;
grant execute on function rename_day_guest(uuid, uuid, text) to anon, authenticated;
