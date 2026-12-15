-- "Lo paga la pareja": servicios que el planner pone en la lista para coordinarlos (misa, souvenirs)
-- pero que la pareja paga directo al proveedor. Son gastos de la pareja compartidos con el planner:
-- ella los edita y registra sus pagos; el planner ve montos y pagos, sin editarlos ni contarlos como ingreso.

-- En el catálogo: el servicio se aplica a la boda ya como gasto de la pareja
alter table planner_package_items add column couple_pays boolean not null default false;

-- Dueño del gasto. Lo que crea el planner es suyo, salvo que lo cree compartido (lo paga la pareja).
-- Después solo cambia en un sentido: el planner puede pasarle a la pareja un servicio suyo
-- (queda compartido con él). La pareja nunca le pasa gastos al planner.
create or replace function budget_items_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.owner := case when is_planner(new.wedding_id) and not new.share_amounts then 'planner' else 'couple' end;
  else
    new.wedding_id := old.wedding_id;
    new.scope := old.scope;
    if coalesce(current_setting('lazo.planner_change', true), '') = 'on' then
      null; -- salió el planner: wedding_members_planner_left pasa todo a la pareja
    elsif old.owner = 'planner' and new.owner = 'couple' and is_planner(old.wedding_id) then
      new.share_amounts := true;
    else
      new.owner := old.owner;
    end if;
  end if;
  if new.owner = 'planner' then
    new.share_amounts := false;
  end if;
  return new;
end $$;

-- Al pasar un servicio a la pareja: su costo interno se borra (ya no es ingreso del planner)
-- y las solicitudes de cambio pendientes sobran (ahora la pareja lo edita directo)
create function budget_items_handed_over() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from planner_item_costs where item_id = new.id;
  update change_requests set status = 'cancelled', resolved_at = now()
  where item_id = new.id and status = 'pending';
  return null;
end $$;
create trigger budget_items_handed_over after update of owner on budget_items
  for each row when (old.owner = 'planner' and new.owner = 'couple')
  execute function budget_items_handed_over();

create or replace function apply_package(p_wedding uuid, p_package uuid) returns int
language plpgsql security invoker set search_path = public as $$
declare
  pkg planner_packages;
  it planner_package_items;
  new_id uuid;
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
    insert into budget_items (wedding_id, concept, category, pricing_model, amount, settle_days_before_event, notes,
                              package_name, share_amounts)
    values (p_wedding, it.concept, it.category, it.pricing_model, it.amount, it.settle_days_before_event, it.notes,
            pkg.name, it.couple_pays)
    returning id into new_id;
    if it.internal_cost is not null and not it.couple_pays then
      insert into planner_item_costs (item_id, wedding_id, internal_cost) values (new_id, p_wedding, it.internal_cost);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function duplicate_package(p_package uuid, p_name text) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  src planner_packages;
  new_id uuid;
begin
  select * into src from planner_packages where id = p_package and planner_id = auth.uid();
  if not found then
    raise exception 'not_allowed';
  end if;
  insert into planner_packages (name, description, position)
  values (p_name, src.description, src.position + 1)
  returning id into new_id;
  insert into planner_package_items (package_id, concept, category, pricing_model, amount, internal_cost,
                                     settle_days_before_event, notes, position, couple_pays)
  select new_id, concept, category, pricing_model, amount, internal_cost, settle_days_before_event, notes, position,
         couple_pays
  from planner_package_items where package_id = p_package;
  return new_id;
end $$;
