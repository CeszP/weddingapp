-- Día de la boda: los invitados escanean un QR, escriben su nombre (sin cuenta) y suben fotos a una galería
-- compartida. El QR lleva un link secreto (day_token); cambiarlo deja sin acceso el anterior.
-- Las fotos son premium (pago de la pareja, o boda con planner).

alter table weddings
  add column day_token uuid unique,
  add column day_open boolean not null default false; -- recibe fotos nuevas

create table wedding_photos (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  path text not null unique, -- <day_token>/<archivo> en el bucket wedding-photos
  guest_name text not null check (length(trim(guest_name)) between 1 and 60),
  guest_key uuid not null,   -- el celular que la subió: solo él puede quitar las suyas
  width int,
  height int,
  removed boolean not null default false, -- quitada (el archivo se borra aparte)
  created_at timestamptz not null default now()
);
create index wedding_photos_wedding_idx on wedding_photos (wedding_id, created_at desc) where not removed;
create index wedding_photos_guest_idx on wedding_photos (guest_key);

alter table wedding_photos enable row level security;
-- La pareja y el planner ven y quitan fotos desde la app; los invitados entran por las funciones de abajo
create policy wp_sel on wedding_photos for select to authenticated using (is_member(wedding_id));
create policy wp_del on wedding_photos for delete to authenticated using (is_member(wedding_id));

-- ¿Se pueden subir fotos con este link?
create function day_upload_ok(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from weddings where day_token::text = t and day_open and is_premium(id)
  )
$$;

-- Bucket público: las rutas llevan el link secreto y un nombre al azar, así que no se pueden adivinar
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wedding-photos', 'wedding-photos', true, 8388608, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy wedding_photos_ins on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'wedding-photos' and public.day_upload_ok((storage.foldername(name))[1]));
-- La pareja y el planner borran cualquier foto de su boda
create policy wedding_photos_del_member on storage.objects for delete to authenticated
  using (bucket_id = 'wedding-photos' and exists (
    select 1 from public.weddings w
    where w.day_token::text = (storage.foldername(name))[1] and public.is_member(w.id)
  ));
-- Un invitado borra el archivo de una foto suya que ya quitó (remove_day_photo).
-- Los invitados no leen la tabla de fotos: lo revisa una función.
create function day_photo_removed(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_photos where path = p and removed)
$$;
create policy wedding_photos_del_removed on storage.objects for delete to anon, authenticated
  using (bucket_id = 'wedding-photos' and public.day_photo_removed(name));

-- Pareja o planner: abrir/cerrar la subida de fotos (la primera vez se crea el link)
create function set_day_open(p_wedding uuid, p_open boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if not can_manage(p_wedding) then
    raise exception 'not_allowed';
  end if;
  if p_open and not is_premium(p_wedding) then
    raise exception 'premium_required';
  end if;
  update weddings set day_open = p_open, day_token = coalesce(day_token, gen_random_uuid())
  where id = p_wedding
  returning day_token into t;
  return t;
end $$;

-- Cambiar el link: el QR anterior deja de funcionar. Las fotos se quedan (siguen en la galería de la app).
create function reset_day_token(p_wedding uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid := gen_random_uuid();
begin
  if not can_manage(p_wedding) then
    raise exception 'not_allowed';
  end if;
  update weddings set day_token = t where id = p_wedding;
  return t;
end $$;

-- Invitado: datos de la boda para la página del QR (null si el link no existe)
create function day_info(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', w.name,
    'event_date', w.event_date,
    'open', w.day_open and is_premium(w.id)
  )
  from weddings w where w.day_token = p_token
$$;

-- Invitado: la galería. "mine" marca las que subió este celular.
create function day_photos(p_token uuid, p_guest_key uuid)
returns table (id uuid, path text, guest_name text, width int, height int, created_at timestamptz, mine boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.path, p.guest_name, p.width, p.height, p.created_at, p.guest_key = p_guest_key
  from wedding_photos p
  join weddings w on w.id = p.wedding_id
  where w.day_token = p_token and not p.removed
  order by p.created_at desc
  limit 2000
$$;

-- Invitado: registrar una foto que ya subió al bucket
create function add_day_photo(
  p_token uuid, p_path text, p_guest_name text, p_guest_key uuid, p_width int default null, p_height int default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  w uuid;
  new_id uuid;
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
  -- Tope por celular para que nadie llene el espacio de la boda
  if (select count(*) from wedding_photos where guest_key = p_guest_key and wedding_id = w) >= 300 then
    raise exception 'too_many_photos';
  end if;
  insert into wedding_photos (wedding_id, path, guest_name, guest_key, width, height)
  values (w, p_path, left(trim(p_guest_name), 60), p_guest_key, p_width, p_height)
  returning id into new_id;
  return new_id;
end $$;

-- Invitado: quitar una foto suya. Devuelve la ruta para que el celular borre el archivo.
create function remove_day_photo(p_id uuid, p_guest_key uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  p text;
begin
  update wedding_photos set removed = true
  where id = p_id and guest_key = p_guest_key and not removed
  returning path into p;
  if p is null then
    raise exception 'photo_not_found';
  end if;
  return p;
end $$;

revoke execute on function day_upload_ok(text), day_photo_removed(text), set_day_open(uuid, boolean), reset_day_token(uuid), day_info(uuid),
  day_photos(uuid, uuid), add_day_photo(uuid, text, text, uuid, int, int), remove_day_photo(uuid, uuid)
  from public;
grant execute on function day_upload_ok(text), day_photo_removed(text), day_info(uuid), day_photos(uuid, uuid),
  add_day_photo(uuid, text, text, uuid, int, int), remove_day_photo(uuid, uuid) to anon, authenticated;
grant execute on function set_day_open(uuid, boolean), reset_day_token(uuid) to authenticated;
