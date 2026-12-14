-- Paquetes: el catálogo de un planner. Cada paquete es una lista de servicios con su precio
-- (fijo o por invitado) y su costo interno. Al aplicarlo a una boda se copian como servicios
-- del planner: lo que se ajuste en esa boda no toca el catálogo, y viceversa.

create table planner_packages (
  id uuid primary key default gen_random_uuid(),
  planner_id uuid not null default auth.uid() references planner_profiles (user_id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table planner_package_items (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references planner_packages on delete cascade,
  concept text not null check (length(trim(concept)) > 0),
  category text,
  pricing_model text not null default 'fixed' check (pricing_model in ('fixed', 'per_guest')),
  amount numeric(12, 2) not null check (amount >= 0), -- total si es fixed; precio por invitado si es per_guest
  internal_cost numeric(12, 2) check (internal_cost >= 0), -- mismo modelo que amount
  settle_days_before_event int check (settle_days_before_event >= 0),
  notes text,
  position int not null default 0
);
create index planner_package_items_package on planner_package_items (package_id);

alter table planner_packages enable row level security;
alter table planner_package_items enable row level security;

-- Solo su dueño los ve: la pareja nunca ve el catálogo ni sus costos
create policy pp_all on planner_packages for all to authenticated
  using (planner_id = auth.uid()) with check (planner_id = auth.uid());
create policy ppi_all on planner_package_items for all to authenticated
  using (exists (select 1 from planner_packages p where p.id = package_id and p.planner_id = auth.uid()))
  with check (exists (select 1 from planner_packages p where p.id = package_id and p.planner_id = auth.uid()));

-- De qué paquete salió un servicio (copia del nombre: el catálogo puede cambiar o borrarse)
alter table budget_items add column package_name text;

-- Copia los servicios de un paquete a una boda. Corre con los permisos de quien llama:
-- las políticas de budget_items y planner_item_costs siguen aplicando.
create function apply_package(p_wedding uuid, p_package uuid) returns int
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
    insert into budget_items (wedding_id, concept, category, pricing_model, amount, settle_days_before_event, notes, package_name)
    values (p_wedding, it.concept, it.category, it.pricing_model, it.amount, it.settle_days_before_event, it.notes, pkg.name)
    returning id into new_id;
    if it.internal_cost is not null then
      insert into planner_item_costs (item_id, wedding_id, internal_cost) values (new_id, p_wedding, it.internal_cost);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Duplicar un paquete (para armar una variante sin empezar de cero)
create function duplicate_package(p_package uuid, p_name text) returns uuid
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
                                     settle_days_before_event, notes, position)
  select new_id, concept, category, pricing_model, amount, internal_cost, settle_days_before_event, notes, position
  from planner_package_items where package_id = p_package;
  return new_id;
end $$;
