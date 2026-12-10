-- Fase 2: invitados por familia, invitación web y confirmación (RSVP) sin registro.
-- Cada familia tiene un link propio (token). Los invitados no tienen cuenta: solo leen su
-- invitación y confirman a través de funciones security definer.

create table guest_groups (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  name text not null,                      -- "Familia Pérez", "Tía Lupe"
  passes int not null default 1 check (passes between 1 and 50),
  phone text,                              -- WhatsApp, con lada
  category text,                           -- "Familia de la novia", "Trabajo"...
  notes text,
  token uuid not null unique default gen_random_uuid(),
  sent_at timestamptz,                     -- cuándo se mandó por WhatsApp
  rsvp_status text not null default 'pending' check (rsvp_status in ('pending','attending','declined')),
  attending_count int not null default 0,
  rsvp_message text,
  rsvp_at timestamptz,
  created_at timestamptz not null default now()
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  group_id uuid not null references guest_groups on delete cascade,
  name text not null,
  attending boolean,                       -- null = sin respuesta
  position int not null default 0
);

create index guest_groups_wedding_idx on guest_groups (wedding_id);
create index guests_group_idx on guests (group_id);

-- Lo que muestra la invitación web (una por boda)
create table invitation_details (
  wedding_id uuid primary key references weddings on delete cascade,
  cover_path text,                         -- ruta de la portada en Storage (bucket invitation-covers)
  message text,
  ceremony_name text,
  ceremony_address text,
  ceremony_time time,
  ceremony_map_url text,
  reception_name text,
  reception_address text,
  reception_time time,
  reception_map_url text,
  dress_code text,
  rsvp_deadline date,
  gifts jsonb not null default '[]',       -- [{ "label": "Liverpool", "url": "https://..." }]
  gifts_note text,                         -- p. ej. "Lluvia de sobres" o datos de transferencia
  itinerary jsonb not null default '[]',   -- [{ "time": "17:00", "label": "Ceremonia" }]
  updated_at timestamptz not null default now()
);

alter table guest_groups enable row level security;
alter table guests enable row level security;
alter table invitation_details enable row level security;

create policy gg_all on guest_groups for all to authenticated using (is_member(wedding_id)) with check (is_member(wedding_id));
create policy g_all on guests for all to authenticated using (is_member(wedding_id)) with check (is_member(wedding_id));
create policy id_all on invitation_details for all to authenticated using (is_member(wedding_id)) with check (is_member(wedding_id));

-- Portadas: lectura pública (las ve cualquiera con la invitación), escritura solo de miembros.
-- La ruta empieza con el id de la boda: <wedding_id>/<archivo>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invitation-covers', 'invitation-covers', true, 3145728, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy covers_sel on storage.objects for select to authenticated
  using (bucket_id = 'invitation-covers' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy covers_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'invitation-covers' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy covers_del on storage.objects for delete to authenticated
  using (bucket_id = 'invitation-covers' and public.is_member(((storage.foldername(name))[1])::uuid));

-- Invitación de una familia (sin sesión). Null si el token no existe.
create function get_invitation(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'wedding', jsonb_build_object('id', w.id, 'name', w.name, 'event_date', w.event_date),
    'details', to_jsonb(d) - 'wedding_id' - 'updated_at',
    'group', jsonb_build_object(
      'name', g.name,
      'passes', g.passes,
      'rsvp_status', g.rsvp_status,
      'attending_count', g.attending_count,
      'rsvp_message', g.rsvp_message,
      'rsvp_at', g.rsvp_at
    ),
    'guests', coalesce(
      (select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'attending', x.attending)
                        order by x.position, x.name)
       from guests x where x.group_id = g.id),
      '[]'::jsonb)
  )
  from guest_groups g
  join weddings w on w.id = g.wedding_id
  left join invitation_details d on d.wedding_id = g.wedding_id
  where g.token = p_token
$$;

-- Confirmación de una familia. p_guests: [{ "id": uuid|null, "name": text, "attending": bool }]
-- Filas sin id son acompañantes que la familia nombra al confirmar (hasta completar sus pases).
create function submit_rsvp(p_token uuid, p_guests jsonb, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare
  g guest_groups;
  deadline date;
  item jsonb;
  existing int;
  new_rows int;
  total int := 0;
  pos int := 0;
begin
  select * into g from guest_groups where token = p_token for update;
  if not found then
    raise exception 'invitation_not_found';
  end if;

  select rsvp_deadline into deadline from invitation_details where wedding_id = g.wedding_id;
  if deadline is not null and current_date > deadline then
    raise exception 'rsvp_closed';
  end if;

  select count(*) into existing from guests where group_id = g.id;
  select count(*) into new_rows
  from jsonb_array_elements(p_guests) e
  where e->>'id' is null and ((e->>'attending')::boolean or nullif(trim(e->>'name'), '') is not null);
  if existing + new_rows > g.passes then
    raise exception 'too_many_guests';
  end if;

  select coalesce(max(position), 0) into pos from guests where group_id = g.id;

  for item in select * from jsonb_array_elements(p_guests) loop
    if item->>'id' is not null then
      update guests set attending = (item->>'attending')::boolean
      where id = (item->>'id')::uuid and group_id = g.id;
    elsif (item->>'attending')::boolean or nullif(trim(item->>'name'), '') is not null then
      pos := pos + 1;
      insert into guests (wedding_id, group_id, name, attending, position)
      values (g.wedding_id, g.id, coalesce(left(nullif(trim(item->>'name'), ''), 120), 'Acompañante'),
              (item->>'attending')::boolean, pos);
    end if;
  end loop;

  select count(*) into total from guests where group_id = g.id and attending;

  update guest_groups set
    attending_count = total,
    rsvp_status = case when total > 0 then 'attending' else 'declined' end,
    rsvp_message = nullif(left(trim(coalesce(p_message, '')), 1000), ''),
    rsvp_at = now()
  where id = g.id;
end $$;

grant execute on function get_invitation(uuid), submit_rsvp(uuid, jsonb, text) to anon, authenticated;
