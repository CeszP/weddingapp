-- Con cuántos invitados se calculan los gastos por invitado.
-- La pareja (o el planner) elige una base y se queda fija:
--   estimate  = el número que escribieron a mano (guest_manual)
--   passes    = la suma de pases de Invitados
--   confirmed = las personas que confirmaron
-- guest_estimate sigue siendo el número que usa toda la app; con passes/confirmed
-- se recalcula solo cada vez que cambia la lista de invitados.

alter table weddings
  add column guest_basis text not null default 'estimate' check (guest_basis in ('estimate', 'passes', 'confirmed')),
  add column guest_manual int check (guest_manual >= 0);

update weddings set guest_manual = guest_estimate;

create function wedding_guest_count(w uuid, basis text) returns int
language sql stable security definer set search_path = public as $$
  select case basis
    when 'passes' then coalesce(sum(passes), 0)::int
    when 'confirmed' then coalesce(sum(attending_count), 0)::int
  end
  from guest_groups where wedding_id = w
$$;
revoke all on function wedding_guest_count(uuid, text) from public, anon;

-- Cambiar la base (y, con 'estimate', el número a mano)
create function set_guest_basis(w uuid, basis text, manual int default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not can_manage(w) then raise exception 'not_allowed'; end if;
  if basis not in ('estimate', 'passes', 'confirmed') then raise exception 'bad_basis'; end if;
  if manual is not null and manual < 0 then raise exception 'bad_number'; end if;

  if basis = 'estimate' then
    update weddings
      set guest_basis = basis,
          guest_manual = coalesce(manual, guest_manual),
          guest_estimate = coalesce(manual, guest_manual, guest_estimate)
      where id = w
      returning guest_estimate into n;
  else
    n := wedding_guest_count(w, basis);
    update weddings set guest_basis = basis, guest_estimate = n where id = w;
  end if;
  return n;
end $$;
revoke all on function set_guest_basis(uuid, text, int) from public, anon;
grant execute on function set_guest_basis(uuid, text, int) to authenticated;

-- Cuando cambia la lista (también cuando una familia confirma), se sigue la base elegida
create function guest_groups_sync_estimate() returns trigger
language plpgsql security definer set search_path = public as $$
declare w uuid := coalesce(new.wedding_id, old.wedding_id);
begin
  update weddings
    set guest_estimate = wedding_guest_count(id, guest_basis)
    where id = w and guest_basis <> 'estimate'
      and guest_estimate is distinct from wedding_guest_count(id, guest_basis);
  return null;
end $$;
create trigger guest_groups_sync_estimate after insert or update of passes, attending_count, rsvp_status or delete
  on guest_groups for each row execute function guest_groups_sync_estimate();

-- Si alguien escribe guest_estimate directo con la base a mano (al crear la boda o al aplicar un
-- paquete), ese es el nuevo número a mano
create function weddings_keep_manual() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.guest_basis = 'estimate' then new.guest_manual := new.guest_estimate; end if;
  return new;
end $$;
create trigger weddings_keep_manual before insert or update of guest_estimate, guest_basis on weddings
  for each row execute function weddings_keep_manual();

-- Que la app vea en vivo el número nuevo (cuando confirma una familia, por ejemplo)
alter publication supabase_realtime add table public.weddings;
