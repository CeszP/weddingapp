-- Banquete con precio por platillo: no todos cuestan lo mismo, y si muchos eligen el caro el presupuesto se descuadra.
-- price: lo que cuesta cada plato (opcional). Banquete compara el costo según lo elegido contra el gasto del banquete.
-- guests_choose_menu: si se apaga, la invitación ya no ofrece platillos (solo alergias) y el organizador los asigna.

alter table menu_options add column price numeric(12, 2) check (price >= 0);

-- Para que el gasto con el que se compara sea de la misma boda
alter table budget_items add constraint budget_items_wedding_item_key unique (wedding_id, id);

alter table weddings
  add column guests_choose_menu boolean not null default true,
  add column menu_budget_item_id uuid,
  add constraint weddings_menu_budget_item_fk foreign key (id, menu_budget_item_id)
    references budget_items (wedding_id, id) on delete set null (menu_budget_item_id);

-- Invitación: avisa si los invitados eligen platillo. Los precios nunca salen aquí.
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
    'menu_open', not is_locked(g.wedding_id, 'menu'),
    'menu_choice', w.guests_choose_menu
  )
  from guest_groups g
  join weddings w on w.id = g.wedding_id
  left join invitation_details d on d.wedding_id = g.wedding_id
  where g.token = p_token
$$;

-- Confirmación: si los invitados no eligen platillo, se respeta el que asignó el organizador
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
  choose boolean;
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
  select guests_choose_menu into choose from weddings where id = g.wedding_id;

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
    if menu_open and choose and (item->>'attending')::boolean and nullif(item->>'menu_option_id', '') is not null then
      select id into dish from menu_options where id = (item->>'menu_option_id')::uuid and wedding_id = g.wedding_id;
    end if;

    if item->>'id' is not null then
      update guests set
        attending = (item->>'attending')::boolean,
        menu_option_id = case when menu_open and choose then dish else menu_option_id end,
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
