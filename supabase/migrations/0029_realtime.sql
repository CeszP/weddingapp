-- Tiempo real
--
-- 1) Página del invitado (/dia/:token, sin cuenta): el servidor avisa por un canal de Broadcast
--    público con el nombre del link ("day-<token>"). El aviso no lleva datos: cada celular vuelve a
--    pedir lo suyo con las funciones de siempre, así que solo se entera quien ya tiene el link.
--    Al cambiar el link, el canal viejo recibe "reset" y esas sesiones se cierran al momento.
-- 2) Pareja y planner: se publican las tablas de la boda para postgres_changes. Realtime respeta
--    RLS, así que cada quien solo recibe lo que ya puede ver.

create function day_notify(w uuid, what text) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select day_token into t from weddings where id = w;
  if t is not null then
    perform realtime.send(jsonb_build_object('what', what), 'change', 'day-' || t, false);
  end if;
end $$;
revoke all on function day_notify(uuid, text) from public, anon, authenticated;

create function day_notify_photos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform day_notify(coalesce(new.wedding_id, old.wedding_id), tg_argv[0]);
  return null;
end $$;
revoke all on function day_notify_photos() from public, anon, authenticated;

create trigger wedding_photos_notify after insert or update or delete on wedding_photos
  for each row execute function day_notify_photos('photos');
create trigger spy_assignments_notify after insert or update or delete on spy_assignments
  for each row execute function day_notify_photos('spy');
create trigger spy_missions_notify after insert or update or delete on spy_missions
  for each row execute function day_notify_photos('spy');
-- Un cambio de nombre se ve en las fotos y en el ranking
create trigger day_guests_notify after insert or update on day_guests
  for each row execute function day_notify_photos('photos');

create function weddings_day_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.day_token is not null and new.day_token is distinct from old.day_token then
    perform realtime.send(jsonb_build_object('what', 'reset'), 'change', 'day-' || old.day_token, false);
  end if;
  if (new.day_open, new.spy_open, new.name, new.event_date, new.day_token)
     is distinct from (old.day_open, old.spy_open, old.name, old.event_date, old.day_token) then
    perform day_notify(new.id, 'info');
  end if;
  return null;
end $$;
revoke all on function weddings_day_notify() from public, anon, authenticated;
create trigger weddings_day_notify after update on weddings
  for each row execute function weddings_day_notify();

-- Pagar Premium también abre las fotos si ya estaban activadas
create function purchases_day_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform day_notify(new.wedding_id, 'info');
  return null;
end $$;
revoke all on function purchases_day_notify() from public, anon, authenticated;
create trigger wedding_purchases_day_notify after insert on wedding_purchases
  for each row execute function purchases_day_notify();

-- Lo que la pareja y el planner ven cambiar sin recargar
alter publication supabase_realtime add table
  public.wedding_members,
  public.wedding_private,
  public.wedding_locks,
  public.budget_items,
  public.payments,
  public.attachments,
  public.planner_item_costs,
  public.guests,
  public.seating_tables,
  public.menu_options,
  public.invitation_details,
  public.honeymoon_tasks,
  public.wedding_photos,
  public.spy_missions,
  public.spy_assignments;
