-- Banquete y cierres.
-- Banquete: el menú de la boda (platillos) y lo que elige cada invitado, con sus alergias.
-- Cierres: en una boda con planner, a partir de una fecha la pareja ya no edita invitados,
-- banquete o mesas directamente; pide el cambio y el planner lo aprueba.

-- Banquete --------------------------------------------------------------------
create table menu_options (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (wedding_id, id)
);

alter table guests
  add column menu_option_id uuid,
  add column dietary_notes text, -- alergias o restricciones
  add constraint guests_menu_fk foreign key (wedding_id, menu_option_id)
    references menu_options (wedding_id, id) on delete set null (menu_option_id);

alter table menu_options enable row level security;
create policy mo_sel on menu_options for select to authenticated using (is_member(wedding_id));
-- El menú lo define quien organiza (el planner si hay; si no, la pareja)
create policy mo_ins on menu_options for insert to authenticated with check (can_manage(wedding_id));
create policy mo_upd on menu_options for update to authenticated
  using (can_manage(wedding_id)) with check (can_manage(wedding_id));
create policy mo_del on menu_options for delete to authenticated using (can_manage(wedding_id));

-- Cierres ----------------------------------------------------------------------
create table wedding_locks (
  wedding_id uuid not null references weddings on delete cascade,
  area text not null check (area in ('guests', 'menu', 'tables')),
  lock_date date not null,
  primary key (wedding_id, area)
);

alter table wedding_locks enable row level security;
create policy wl_sel on wedding_locks for select to authenticated using (is_member(wedding_id));
-- Los cierres los pone el planner (sin planner la pareja decide todo y no aplican)
create policy wl_ins on wedding_locks for insert to authenticated
  with check (is_planner(wedding_id) and can_manage(wedding_id));
create policy wl_upd on wedding_locks for update to authenticated
  using (is_planner(wedding_id) and can_manage(wedding_id)) with check (is_planner(wedding_id) and can_manage(wedding_id));
create policy wl_del on wedding_locks for delete to authenticated
  using (is_planner(wedding_id) and can_manage(wedding_id));

-- ¿Esa parte de la boda ya cerró? Solo cuenta en bodas con planner.
create function is_locked(w uuid, p_area text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from wedding_locks l join weddings wd on wd.id = l.wedding_id
    where l.wedding_id = w and l.area = p_area and l.lock_date <= current_date and wd.planner_id is not null
  )
$$;

-- Revisa el cierre de un área para quien edita desde la app. Las confirmaciones de las familias
-- (sin sesión) tienen sus propias reglas; si la boda se está borrando, tampoco aplica.
create function check_area_lock(w uuid, p_area text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from weddings where id = w) then
    return;
  end if;
  if is_locked(w, p_area) and not can_manage(w) then
    raise exception 'area_locked:%', p_area;
  end if;
end $$;

create function guest_groups_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if (new.name, new.passes, new.phone, new.category, new.notes, new.rsvp_status, new.attending_count, new.rsvp_message)
       is distinct from
       (old.name, old.passes, old.phone, old.category, old.notes, old.rsvp_status, old.attending_count, old.rsvp_message) then
      perform check_area_lock(new.wedding_id, 'guests');
    end if;
    if new.table_id is distinct from old.table_id then
      perform check_area_lock(new.wedding_id, 'tables');
    end if;
    return new;
  end if;
  perform check_area_lock(coalesce(new.wedding_id, old.wedding_id), 'guests');
  return coalesce(new, old);
end $$;
create trigger guest_groups_lock before insert or update or delete on guest_groups
  for each row execute function guest_groups_lock();

create function guests_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if (new.name, new.attending, new.position) is distinct from (old.name, old.attending, old.position) then
      perform check_area_lock(new.wedding_id, 'guests');
    end if;
    if new.table_id is distinct from old.table_id then
      perform check_area_lock(new.wedding_id, 'tables');
    end if;
    if (new.menu_option_id, new.dietary_notes) is distinct from (old.menu_option_id, old.dietary_notes) then
      perform check_area_lock(new.wedding_id, 'menu');
    end if;
    return new;
  end if;
  perform check_area_lock(coalesce(new.wedding_id, old.wedding_id), 'guests');
  return coalesce(new, old);
end $$;
create trigger guests_lock before insert or update or delete on guests
  for each row execute function guests_lock();

create function seating_tables_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  perform check_area_lock(coalesce(new.wedding_id, old.wedding_id), 'tables');
  return coalesce(new, old);
end $$;
create trigger seating_tables_lock before insert or update or delete on seating_tables
  for each row execute function seating_tables_lock();

-- Invitación: también el menú (si lo hay y no ha cerrado) y lo que eligió cada quien ----------
create or replace function get_invitation(p_token uuid) returns jsonb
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
      (select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'attending', x.attending,
                                           'menu_option_id', x.menu_option_id, 'dietary_notes', x.dietary_notes)
                        order by x.position, x.name)
       from guests x where x.group_id = g.id),
      '[]'::jsonb),
    'menu', coalesce(
      (select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'description', m.description)
                        order by m.position, m.created_at)
       from menu_options m where m.wedding_id = g.wedding_id),
      '[]'::jsonb),
    'menu_open', not is_locked(g.wedding_id, 'menu')
  )
  from guest_groups g
  join weddings w on w.id = g.wedding_id
  left join invitation_details d on d.wedding_id = g.wedding_id
  where g.token = p_token
$$;

-- Confirmación: además del "va / no va", el platillo y las alergias de cada quien.
-- p_guests: [{ "id": uuid|null, "name": text, "attending": bool, "menu_option_id": uuid|null, "dietary_notes": text }]
create or replace function submit_rsvp(p_token uuid, p_guests jsonb, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare
  g guest_groups;
  deadline date;
  item jsonb;
  existing int;
  new_rows int;
  total int := 0;
  pos int := 0;
  menu_open boolean;
  dish uuid;
begin
  select * into g from guest_groups where token = p_token for update;
  if not found then
    raise exception 'invitation_not_found';
  end if;

  select rsvp_deadline into deadline from invitation_details where wedding_id = g.wedding_id;
  if deadline is not null and current_date > deadline then
    raise exception 'rsvp_closed';
  end if;
  menu_open := not is_locked(g.wedding_id, 'menu');

  select count(*) into existing from guests where group_id = g.id;
  select count(*) into new_rows
  from jsonb_array_elements(p_guests) e
  where e->>'id' is null and ((e->>'attending')::boolean or nullif(trim(e->>'name'), '') is not null);
  if existing + new_rows > g.passes then
    raise exception 'too_many_guests';
  end if;

  select coalesce(max(position), 0) into pos from guests where group_id = g.id;

  for item in select * from jsonb_array_elements(p_guests) loop
    -- Solo platillos de esta boda; quien no va no necesita platillo
    dish := null;
    if menu_open and (item->>'attending')::boolean and nullif(item->>'menu_option_id', '') is not null then
      select id into dish from menu_options where id = (item->>'menu_option_id')::uuid and wedding_id = g.wedding_id;
    end if;

    if item->>'id' is not null then
      update guests set
        attending = (item->>'attending')::boolean,
        menu_option_id = case when menu_open then dish else menu_option_id end,
        dietary_notes = case when menu_open
          then nullif(left(trim(coalesce(item->>'dietary_notes', '')), 300), '') else dietary_notes end
      where id = (item->>'id')::uuid and group_id = g.id;
    elsif (item->>'attending')::boolean or nullif(trim(item->>'name'), '') is not null then
      pos := pos + 1;
      insert into guests (wedding_id, group_id, name, attending, position, menu_option_id, dietary_notes)
      values (g.wedding_id, g.id, coalesce(left(nullif(trim(item->>'name'), ''), 120), 'Acompañante'),
              (item->>'attending')::boolean, pos, dish,
              case when menu_open then nullif(left(trim(coalesce(item->>'dietary_notes', '')), 300), '') end);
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

-- Solicitudes para lo cerrado ---------------------------------------------------
-- area_note: un cambio descrito con texto (invitados, mesas o banquete); el planner lo hace a mano.
-- menu_choice: cambiar platillo/alergias de una persona; al aprobar se aplica solo.
alter table change_requests drop constraint change_requests_kind_check;
alter table change_requests add constraint change_requests_kind_check
  check (kind in ('item_update', 'item_new', 'area_note', 'menu_choice'));

create or replace function resolve_change_request(p_id uuid, p_approve boolean, p_response text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r change_requests;
  c jsonb;
  new_item uuid;
  dish uuid;
begin
  select * into r from change_requests where id = p_id for update;
  if not found or not is_member(r.wedding_id) then
    raise exception 'request_not_found';
  end if;
  if not (is_planner(r.wedding_id) and can_manage(r.wedding_id)) then
    raise exception 'not_allowed';
  end if;
  if r.status <> 'pending' then
    raise exception 'request_not_pending';
  end if;

  c := r.changes;
  if p_approve and r.kind = 'item_update' then
    update budget_items set
      concept = case when c ? 'concept' then coalesce(nullif(trim(c->>'concept'), ''), concept) else concept end,
      category = case when c ? 'category' then nullif(trim(c->>'category'), '') else category end,
      vendor = case when c ? 'vendor' then nullif(trim(c->>'vendor'), '') else vendor end,
      pricing_model = case when c ? 'pricing_model' then c->>'pricing_model' else pricing_model end,
      amount = case when c ? 'amount' then (c->>'amount')::numeric else amount end,
      settle_days_before_event = case when c ? 'settle_days_before_event'
        then (c->>'settle_days_before_event')::int else settle_days_before_event end
    where id = r.item_id and owner = 'planner';
    if not found then
      raise exception 'item_not_found';
    end if;
  elsif p_approve and r.kind = 'item_new' then
    if coalesce(trim(c->>'concept'), '') = '' then
      raise exception 'concept_required';
    end if;
    insert into budget_items (wedding_id, scope, concept, category, vendor, pricing_model, amount, settle_days_before_event)
    values (
      r.wedding_id, 'wedding', trim(c->>'concept'), nullif(trim(c->>'category'), ''), nullif(trim(c->>'vendor'), ''),
      coalesce(c->>'pricing_model', 'fixed'), (c->>'amount')::numeric, (c->>'settle_days_before_event')::int
    )
    returning id into new_item;
  elsif p_approve and r.kind = 'menu_choice' then
    if nullif(c->>'menu_option_id', '') is not null then
      select id into dish from menu_options where id = (c->>'menu_option_id')::uuid and wedding_id = r.wedding_id;
      if dish is null then
        raise exception 'menu_option_not_found';
      end if;
    end if;
    update guests set
      menu_option_id = dish,
      dietary_notes = case when c ? 'dietary_notes' then nullif(trim(c->>'dietary_notes'), '') else dietary_notes end
    where id = (c->>'guest_id')::uuid and wedding_id = r.wedding_id;
    if not found then
      raise exception 'guest_not_found';
    end if;
  end if;
  -- area_note: aprobar solo la marca como atendida

  update change_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    response = nullif(trim(p_response), ''),
    resolved_by = auth.uid(),
    resolved_at = now(),
    item_id = coalesce(new_item, item_id)
  where id = p_id;
end $$;

revoke execute on function is_locked(uuid, text), check_area_lock(uuid, text) from public, anon;
grant execute on function is_locked(uuid, text), check_area_lock(uuid, text) to authenticated;
