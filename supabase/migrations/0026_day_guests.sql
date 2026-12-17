-- Invitados del día de la boda: cada celular (guest_key) con su nombre. Dos celulares no pueden usar el mismo
-- nombre en la misma boda, para que la galería y el ranking no se confundan. Se compara sin mayúsculas,
-- acentos ni espacios de más ("dávid " = "David").

create function day_name_key(p text) returns text
language sql immutable as $$
  select lower(translate(regexp_replace(trim(p), '\s+', ' ', 'g'), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))
$$;

create table day_guests (
  wedding_id uuid not null references weddings on delete cascade,
  guest_key uuid not null,
  name text not null check (length(trim(name)) between 1 and 60),
  name_key text generated always as (day_name_key(name)) stored,
  created_at timestamptz not null default now(),
  primary key (wedding_id, guest_key),
  unique (wedding_id, name_key)
);
alter table day_guests enable row level security; -- solo por las funciones de abajo

-- Los que ya subieron fotos antes de este cambio quedan registrados con su último nombre
-- (si dos celulares usaban el mismo, se queda el primero; el otro tendrá que elegir otro al volver)
insert into day_guests (wedding_id, guest_key, name)
select distinct on (wedding_id, day_name_key(guest_name)) wedding_id, guest_key, guest_name
from (
  select distinct on (wedding_id, guest_key) wedding_id, guest_key, guest_name, created_at
  from wedding_photos order by wedding_id, guest_key, created_at desc
) last_name
order by wedding_id, day_name_key(guest_name), created_at
on conflict do nothing;

-- Invitado: entrar o cambiar de nombre. Sus fotos ya subidas toman el nombre nuevo.
create function join_day_guest(p_token uuid, p_guest_key uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  w uuid;
  n text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
begin
  select id into w from weddings where day_token = p_token;
  if w is null then
    raise exception 'day_not_found';
  end if;
  if length(n) = 0 then
    raise exception 'name_required';
  end if;
  if exists (
    select 1 from day_guests
    where wedding_id = w and name_key = day_name_key(n) and guest_key <> p_guest_key
  ) then
    raise exception 'name_taken';
  end if;
  insert into day_guests (wedding_id, guest_key, name) values (w, p_guest_key, n)
  on conflict (wedding_id, guest_key) do update set name = excluded.name;
  update wedding_photos set guest_name = n where wedding_id = w and guest_key = p_guest_key and guest_name <> n;
end $$;

-- La función de la versión anterior (cambiar nombre) pasa por la misma revisión
create or replace function rename_day_guest(p_token uuid, p_guest_key uuid, p_name text) returns void
language sql security definer set search_path = public as $$
  select join_day_guest(p_token, p_guest_key, p_name)
$$;

revoke execute on function join_day_guest(uuid, uuid, text) from public;
grant execute on function join_day_guest(uuid, uuid, text) to anon, authenticated;
