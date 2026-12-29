-- apply_package ordenaba por una columna que budget_items no tiene (created_at): fallaba con cualquier paquete
create or replace function apply_package(p_wedding uuid, p_package uuid, p_replace text[] default '{}') returns int
language plpgsql security invoker set search_path = public as $$
declare
  pkg planner_packages;
  it planner_package_items;
  existing budget_items;
  new_id uuid;
  replace_keys text[] := array(select day_name_key(x) from unnest(coalesce(p_replace, '{}')) x);
  n int := 0;
begin
  select * into pkg from planner_packages where id = p_package and planner_id = auth.uid();
  if not found then
    raise exception 'not_allowed';
  end if;
  if not (is_planner(p_wedding) and can_manage(p_wedding)) then
    raise exception 'not_allowed';
  end if;

  for it in select * from planner_package_items where package_id = p_package order by position, concept loop
    select * into existing from budget_items
    where wedding_id = p_wedding and scope = 'wedding' and day_name_key(concept) = day_name_key(it.concept)
    order by owner = 'planner' desc, id
    limit 1;

    if found then
      -- Repetido: solo se cambia si lo pidieron y es un servicio del planner
      if existing.owner = 'planner' and day_name_key(it.concept) = any (replace_keys) then
        update budget_items set
          category = it.category, pricing_model = it.pricing_model, amount = it.amount,
          settle_days_before_event = it.settle_days_before_event, notes = coalesce(it.notes, notes),
          package_name = pkg.name,
          min_guests = case when it.pricing_model = 'per_guest' then pkg.min_guests end
        where id = existing.id;
        if it.internal_cost is not null then
          insert into planner_item_costs (item_id, wedding_id, internal_cost) values (existing.id, p_wedding, it.internal_cost)
          on conflict (item_id) do update set internal_cost = excluded.internal_cost, updated_at = now();
        end if;
        n := n + 1;
      end if;
      continue;
    end if;

    insert into budget_items (wedding_id, concept, category, pricing_model, amount, settle_days_before_event, notes,
                              package_name, share_amounts, min_guests)
    values (p_wedding, it.concept, it.category, it.pricing_model, it.amount, it.settle_days_before_event, it.notes,
            pkg.name, it.couple_pays, case when it.pricing_model = 'per_guest' then pkg.min_guests end)
    returning id into new_id;
    if it.internal_cost is not null and not it.couple_pays then
      insert into planner_item_costs (item_id, wedding_id, internal_cost) values (new_id, p_wedding, it.internal_cost);
    end if;
    n := n + 1;
  end loop;

  -- Platillos: los que la boda aún no tiene (por nombre)
  insert into menu_options (wedding_id, name, description, price, position)
  select p_wedding, d.name, d.description, d.price,
         coalesce((select max(position) + 1 from menu_options where wedding_id = p_wedding), 0) + d.position
  from planner_package_dishes d
  where d.package_id = p_package
    and not exists (select 1 from menu_options m where m.wedding_id = p_wedding and day_name_key(m.name) = day_name_key(d.name));

  return n;
end $$;
