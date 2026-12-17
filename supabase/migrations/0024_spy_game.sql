-- Juego de espías: al entrar por el QR del día, cada invitado recibe una misión secreta al azar.
-- La cumple subiendo una foto de prueba, que suma puntos en cuanto se sube. La pareja puede quitar una foto
-- tramposa y sus puntos se restan. Hay un ranking de agentes.
-- Las misiones empiezan con una lista sugerida que la pareja puede editar, apagar o ampliar.

alter table weddings add column spy_open boolean not null default false;

create table spy_missions (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  text text not null check (length(trim(text)) between 3 and 200),
  points int not null default 1 check (points between 1 and 3), -- 1 fácil, 2 media, 3 difícil
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index spy_missions_wedding_idx on spy_missions (wedding_id);

alter table spy_missions enable row level security;
create policy spy_missions_sel on spy_missions for select to authenticated using (is_member(wedding_id));
create policy spy_missions_ins on spy_missions for insert to authenticated with check (can_manage(wedding_id));
create policy spy_missions_upd on spy_missions for update to authenticated
  using (can_manage(wedding_id)) with check (can_manage(wedding_id));
create policy spy_missions_del on spy_missions for delete to authenticated using (can_manage(wedding_id));

-- La foto de prueba lleva su misión. Si la pareja borra la misión, la foto se queda y sus puntos se van.
alter table wedding_photos add column mission_id uuid references spy_missions on delete set null;
create index wedding_photos_mission_idx on wedding_photos (wedding_id, guest_key) where mission_id is not null;

-- Qué misiones le han tocado a cada celular. Solo una activa a la vez.
create table spy_assignments (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  guest_key uuid not null,
  mission_id uuid not null references spy_missions on delete cascade,
  status text not null default 'active' check (status in ('active', 'done', 'skipped')),
  photo_id uuid references wedding_photos on delete cascade, -- la prueba; si se borra, la misión se libera
  created_at timestamptz not null default now(),
  unique (guest_key, mission_id)
);
create unique index spy_assignments_one_active on spy_assignments (guest_key) where status = 'active';
create index spy_assignments_wedding_idx on spy_assignments (wedding_id, mission_id);
alter table spy_assignments enable row level security; -- solo por las funciones de abajo

-- Si se quita la foto de prueba (el invitado la quita), la misión deja de contar
create function spy_photo_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.removed and not old.removed and old.mission_id is not null then
    delete from spy_assignments where photo_id = old.id;
  end if;
  return new;
end $$;
create trigger wedding_photos_spy_removed after update of removed on wedding_photos
  for each row execute function spy_photo_removed();

-- Lista sugerida para empezar (solo si la boda no tiene misiones)
create function spy_seed_missions(p_wedding uuid) returns void
language sql security definer set search_path = public as $$
  insert into spy_missions (wedding_id, text, points)
  select p_wedding, t, p
  from (values
    ('Tómate una selfie con los novios.', 1),
    ('Brinda con alguien de otra mesa y que quede en la foto.', 1),
    ('Foto de los zapatos de toda tu mesa.', 1),
    ('Foto con alguien que vaya vestido del mismo color que tú.', 1),
    ('Foto de tu mesa haciendo la cara más chistosa posible.', 1),
    ('Foto del pastel antes de que lo partan.', 1),
    ('Tómate una foto con alguien que no conocías antes de hoy.', 2),
    ('Foto de alguien bailando sin que se dé cuenta.', 2),
    ('Consigue que un mesero salga sonriendo en tu foto.', 2),
    ('Foto con la persona de mayor edad de la fiesta.', 2),
    ('Junta a tres personas de mesas distintas en una misma foto.', 2),
    ('Foto con alguien que viajó desde otra ciudad para venir.', 2),
    ('Foto de tu mesa formando un corazón con las manos.', 2),
    ('Consigue que uno de los novios te preste algo suyo para la foto.', 3),
    ('Foto con el DJ o con los músicos.', 3),
    ('Foto con los papás de alguno de los novios.', 3),
    ('Organiza un trenecito de al menos 5 personas y captúralo.', 3),
    ('Foto bailando con alguien que no conocías.', 3)
  ) as s(t, p)
  where not exists (select 1 from spy_missions where wedding_id = p_wedding)
$$;

-- Pareja o planner: prender o apagar el juego. La primera vez se carga la lista sugerida.
create function set_spy_open(p_wedding uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage(p_wedding) then
    raise exception 'not_allowed';
  end if;
  if p_open and not is_premium(p_wedding) then
    raise exception 'premium_required';
  end if;
  update weddings set spy_open = p_open where id = p_wedding;
  if p_open then
    perform spy_seed_missions(p_wedding);
  end if;
end $$;

-- ¿El juego está corriendo para este link? (necesita también la subida de fotos abierta)
create function spy_wedding(p_token uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from weddings where day_token = p_token and spy_open and day_open and is_premium(id)
$$;

-- Ranking de una boda: puntos por celular (fotos de prueba que siguen en la galería)
create function spy_scores(p_wedding uuid)
returns table (guest_key uuid, guest_name text, points bigint, missions bigint, reached timestamptz)
language sql stable security definer set search_path = public as $$
  select p.guest_key,
         (array_agg(p.guest_name order by p.created_at desc))[1],
         sum(m.points),
         count(*),
         max(p.created_at)
  from wedding_photos p
  join spy_missions m on m.id = p.mission_id
  where p.wedding_id = p_wedding and not p.removed
  group by p.guest_key
  order by 3 desc, 5 asc
$$;

-- Invitado: su misión actual, sus puntos y el top 5. Si no tiene misión, le toca una al azar
-- (de preferencia de las que menos gente tiene, para que no todos hagan lo mismo).
-- Con p_skip cambia la misión actual por otra (máximo 3 veces).
create function spy_state(p_token uuid, p_guest_key uuid, p_skip boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w uuid := spy_wedding(p_token);
  cur spy_assignments;
  skips int;
  mission spy_missions;
  me record;
  my_rank int;
begin
  if w is null then
    return jsonb_build_object('enabled', false);
  end if;

  -- Una misión que la pareja apagó deja de estar activa para quien la tenía
  delete from spy_assignments a using spy_missions m
  where a.guest_key = p_guest_key and a.wedding_id = w and a.status = 'active'
    and m.id = a.mission_id and not m.active;

  select * into cur from spy_assignments where guest_key = p_guest_key and wedding_id = w and status = 'active';
  select count(*) into skips from spy_assignments where guest_key = p_guest_key and wedding_id = w and status = 'skipped';

  if p_skip and cur.id is not null then
    if skips >= 3 then
      raise exception 'no_skips_left';
    end if;
    update spy_assignments set status = 'skipped' where id = cur.id;
    skips := skips + 1;
    cur := null;
  end if;

  if cur.id is null then
    select m.* into mission
    from spy_missions m
    where m.wedding_id = w and m.active
      and not exists (select 1 from spy_assignments a where a.guest_key = p_guest_key and a.mission_id = m.id)
    order by (select count(*) from spy_assignments a where a.mission_id = m.id), random()
    limit 1;
    if mission.id is not null then
      insert into spy_assignments (wedding_id, guest_key, mission_id) values (w, p_guest_key, mission.id)
      on conflict do nothing;
    end if;
  else
    select * into mission from spy_missions where id = cur.mission_id;
  end if;

  select s.points, s.missions into me from spy_scores(w) s where s.guest_key = p_guest_key;
  select r into my_rank from (
    select s.guest_key, row_number() over (order by s.points desc, s.reached asc) as r from spy_scores(w) s
  ) x where x.guest_key = p_guest_key;

  return jsonb_build_object(
    'enabled', true,
    'mission', case when mission.id is null then null
                    else jsonb_build_object('id', mission.id, 'text', mission.text, 'points', mission.points) end,
    'skips_left', greatest(0, 3 - skips),
    'points', coalesce(me.points, 0),
    'done', coalesce(me.missions, 0),
    'rank', my_rank,
    'players', (select count(*) from spy_scores(w)),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.guest_name, 'points', s.points, 'me', s.guest_key = p_guest_key))
      from (select * from spy_scores(w) limit 5) s
    ), '[]'::jsonb)
  );
end $$;

-- Las fotos del invitado ahora pueden ser prueba de su misión activa
drop function add_day_photo(uuid, text, text, uuid, int, int);
create function add_day_photo(
  p_token uuid, p_path text, p_guest_name text, p_guest_key uuid, p_width int default null, p_height int default null,
  p_mission uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  w uuid;
  new_id uuid;
  a uuid;
begin
  select id into w from weddings where day_token = p_token and day_open and is_premium(id);
  if w is null then
    raise exception 'day_closed';
  end if;
  if p_path not like p_token::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'wedding-photos' and name = p_path) then
    raise exception 'invalid_photo';
  end if;
  if coalesce(length(trim(p_guest_name)), 0) = 0 then
    raise exception 'name_required';
  end if;
  if (select count(*) from wedding_photos where guest_key = p_guest_key and wedding_id = w) >= 300 then
    raise exception 'too_many_photos';
  end if;
  if p_mission is not null then
    if spy_wedding(p_token) is null then
      raise exception 'spy_closed';
    end if;
    select id into a from spy_assignments
    where guest_key = p_guest_key and wedding_id = w and mission_id = p_mission and status = 'active';
    if a is null then
      raise exception 'mission_not_active';
    end if;
  end if;
  insert into wedding_photos (wedding_id, path, guest_name, guest_key, width, height, mission_id)
  values (w, p_path, left(trim(p_guest_name), 60), p_guest_key, p_width, p_height, p_mission)
  returning id into new_id;
  if a is not null then
    update spy_assignments set status = 'done', photo_id = new_id where id = a;
  end if;
  return new_id;
end $$;

-- La galería del invitado muestra qué misión cumple cada foto (ya cumplida deja de ser secreta)
drop function day_photos(uuid, uuid);
create function day_photos(p_token uuid, p_guest_key uuid)
returns table (
  id uuid, path text, guest_name text, width int, height int, created_at timestamptz, mine boolean, mission text
)
language sql stable security definer set search_path = public as $$
  select p.id, p.path, p.guest_name, p.width, p.height, p.created_at, p.guest_key = p_guest_key, m.text
  from wedding_photos p
  join weddings w on w.id = p.wedding_id
  left join spy_missions m on m.id = p.mission_id
  where w.day_token = p_token and not p.removed
  order by p.created_at desc
  limit 2000
$$;

-- day_info avisa si el juego está corriendo
create or replace function day_info(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', w.name,
    'event_date', w.event_date,
    'open', w.day_open and is_premium(w.id),
    'spy', w.spy_open and w.day_open and is_premium(w.id)
  )
  from weddings w where w.day_token = p_token
$$;

-- Ranking para la pareja y el planner (con el celular, para distinguir dos invitados con el mismo nombre)
create function spy_ranking(p_wedding uuid)
returns table (guest_key uuid, guest_name text, points bigint, missions bigint, reached timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_wedding) then
    raise exception 'not_allowed';
  end if;
  return query select * from spy_scores(p_wedding);
end $$;

revoke execute on function spy_photo_removed(), spy_seed_missions(uuid), set_spy_open(uuid, boolean),
  spy_wedding(uuid), spy_scores(uuid), spy_state(uuid, uuid, boolean),
  add_day_photo(uuid, text, text, uuid, int, int, uuid), day_photos(uuid, uuid), spy_ranking(uuid)
  from public;
grant execute on function spy_state(uuid, uuid, boolean), add_day_photo(uuid, text, text, uuid, int, int, uuid),
  day_photos(uuid, uuid) to anon, authenticated;
grant execute on function set_spy_open(uuid, boolean), spy_ranking(uuid) to authenticated;
