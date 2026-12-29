-- Ajustes del planner tras la ronda de pruebas
--  1. Mínimo de invitados por paquete: lo que se cobra por invitado usa el mayor entre los invitados
--     de la boda y el mínimo.
--  2. Platillos en los paquetes; al aplicar el paquete pasan al banquete de la boda.
--  3. Servicio repetido al aplicar un paquete: por cada uno, dejar el actual o cambiarlo por el nuevo.
--  4. from_planner: el gasto lo puso el planner (aunque después lo pague la pareja). Con eso la app
--     pide comprobante a la pareja al registrar sus pagos.
--  5. No se crean bodas con fecha pasada.
--  6. Abonos de la pareja: con comprobante; el planner decide a dónde va (automático, a los conceptos
--     y montos que elija, o saldo a favor) y aplica el saldo a favor cuando quiera.

-- 1. Mínimo de invitados ---------------------------------------------------------------------------
alter table planner_packages add column min_guests int check (min_guests > 0);
alter table budget_items add column min_guests int check (min_guests > 0);

create or replace view item_totals with (security_invoker = true) as
select i.id, i.wedding_id, i.concept, i.category, i.covered_by,
       t.total,
       least(i.covered_amount, t.total) as covered,
       t.total - least(i.covered_amount, t.total) as couple_share,
       coalesce(sum(p.amount) filter (where p.paid_on is not null), 0) as paid,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'couple'), 0) as paid_by_couple,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'third_party'), 0) as paid_by_third_party,
       i.scope
from budget_items i
join weddings w on w.id = i.wedding_id
cross join lateral (
  select case i.pricing_model
           when 'per_guest' then i.amount * greatest(coalesce(w.guest_estimate, 0), coalesce(i.min_guests, 0))
           when 'open' then greatest(
             coalesce(i.amount, 0),
             (select coalesce(sum(p2.amount), 0) from payments p2 where p2.item_id = i.id)
           )
           else i.amount
         end as total
) t
left join payments p on p.item_id = i.id
group by i.id, w.guest_estimate, t.total;

-- 2. Platillos del paquete -------------------------------------------------------------------------
create table planner_package_dishes (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references planner_packages on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  price numeric(12, 2) check (price >= 0),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index planner_package_dishes_package_idx on planner_package_dishes (package_id);
alter table planner_package_dishes enable row level security;
create policy ppd_all on planner_package_dishes for all to authenticated
  using (exists (select 1 from planner_packages p where p.id = package_id and p.planner_id = auth.uid()))
  with check (exists (select 1 from planner_packages p where p.id = package_id and p.planner_id = auth.uid()));

-- 4. Quién puso el gasto ---------------------------------------------------------------------------
alter table budget_items add column from_planner boolean not null default false;
-- Lo que ya existe: lo del planner, y lo que le pasó a la pareja desde un paquete
update budget_items i set from_planner = true
from weddings w
where w.id = i.wedding_id and w.planner_id is not null
  and (i.owner = 'planner' or (i.share_amounts and i.package_name is not null));

create or replace function budget_items_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.owner := case when is_planner(new.wedding_id) and not new.share_amounts then 'planner' else 'couple' end;
    new.from_planner := is_planner(new.wedding_id);
  else
    new.wedding_id := old.wedding_id;
    new.scope := old.scope;
    new.from_planner := old.from_planner;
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

-- 3 y 2. Aplicar paquete: repetidos y platillos ----------------------------------------------------
-- p_replace: conceptos repetidos que se cambian por los del paquete (se actualiza el servicio que ya
-- estaba y se conservan sus pagos). Los demás repetidos se dejan como están.
drop function apply_package(uuid, uuid);
create function apply_package(p_wedding uuid, p_package uuid, p_replace text[] default '{}') returns int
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
    order by owner = 'planner' desc, created_at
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
revoke all on function apply_package(uuid, uuid, text[]) from public, anon;
grant execute on function apply_package(uuid, uuid, text[]) to authenticated;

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
  insert into planner_packages (name, description, position, min_guests)
  values (p_name, src.description, src.position + 1, src.min_guests)
  returning id into new_id;
  insert into planner_package_items (package_id, concept, category, pricing_model, amount, internal_cost,
                                     settle_days_before_event, notes, position, couple_pays)
  select new_id, concept, category, pricing_model, amount, internal_cost, settle_days_before_event, notes, position,
         couple_pays
  from planner_package_items where package_id = p_package;
  insert into planner_package_dishes (package_id, name, description, price, position)
  select new_id, name, description, price, position from planner_package_dishes where package_id = p_package;
  return new_id;
end $$;

-- 5. Sin fechas pasadas al crear -------------------------------------------------------------------
-- Un día de margen por la zona horaria (la app ya no deja elegir antes de hoy)
create function weddings_no_past_date() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.event_date is not null and new.event_date < current_date - 1 then
    raise exception 'past_event_date';
  end if;
  return new;
end $$;
create trigger weddings_no_past_date before insert on weddings
  for each row execute function weddings_no_past_date();

-- 6. Abonos con comprobante y a dónde van ----------------------------------------------------------
-- Comprobantes de abonos: documents/<boda>/abonos/<archivo>. Los sube la pareja; los ve quien organiza.
create policy docs_abonos_sel on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[2] = 'abonos'
         and public.is_member(((storage.foldername(name))[1])::uuid));
create policy docs_abonos_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[2] = 'abonos'
              and public.is_couple(((storage.foldername(name))[1])::uuid));
create policy docs_abonos_del on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[2] = 'abonos'
         and public.is_couple(((storage.foldername(name))[1])::uuid));

-- Un abono avisado nuevo debe traer su comprobante
create function change_requests_receipt() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind = 'account_payment' and coalesce(new.changes->>'receipt_path', '') = '' then
    raise exception 'receipt_required';
  end if;
  return new;
end $$;
create trigger change_requests_receipt before insert on change_requests
  for each row execute function change_requests_receipt();

-- Saldo a favor: lo que el planner no aplicó a ningún servicio
create table wedding_credits (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  remaining numeric(12, 2) not null check (remaining >= 0),
  paid_on date not null default current_date,
  method text,
  receipt_path text,
  receipt_name text,
  receipt_mime text,
  request_id uuid references change_requests on delete set null,
  created_at timestamptz not null default now()
);
create index wedding_credits_wedding_idx on wedding_credits (wedding_id);
alter table wedding_credits enable row level security;
create policy wc_sel on wedding_credits for select to authenticated using (is_member(wedding_id));
alter publication supabase_realtime add table public.wedding_credits;

-- Reparte un monto entre los servicios del planner y devuelve cuánto se aplicó.
--   auto:   como un abono a cuenta (lo que vence antes primero), sobre p_items o todos sus servicios
--   manual: p_allocation = [{"item_id": ..., "amount": ...}]
--   credit: nada (todo queda como saldo a favor)
create function allocate_to_planner_items(
  p_wedding uuid, p_amount numeric, p_paid_on date, p_method text, p_mode text, p_items uuid[], p_allocation jsonb
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  items uuid[];
  due numeric;
  apply numeric;
  part jsonb;
  total numeric := 0;
begin
  if p_mode = 'credit' then
    return 0;
  elsif p_mode = 'auto' then
    select array_agg(i.id) into items from budget_items i
    where i.wedding_id = p_wedding and i.owner = 'planner' and i.scope = 'wedding'
      and (p_items is null or i.id = any (p_items));
    if items is null then
      return 0;
    end if;
    due := (plan_account_payment(p_wedding, items, null)->>'total_due')::numeric;
    apply := least(p_amount, coalesce(due, 0));
    if apply > 0 then
      perform apply_account_payment(p_wedding, items, apply, p_paid_on, p_method);
    end if;
    return greatest(apply, 0);
  elsif p_mode = 'manual' then
    select coalesce(sum((x->>'amount')::numeric), 0) into total from jsonb_array_elements(coalesce(p_allocation, '[]')) x;
    if total > p_amount then
      raise exception 'exceeds_amount';
    end if;
    for part in select * from jsonb_array_elements(coalesce(p_allocation, '[]')) loop
      if (part->>'amount')::numeric <= 0 then
        continue;
      end if;
      if not exists (select 1 from budget_items where id = (part->>'item_id')::uuid and wedding_id = p_wedding and owner = 'planner') then
        raise exception 'item_not_found';
      end if;
      perform apply_account_payment(p_wedding, array[(part->>'item_id')::uuid], (part->>'amount')::numeric, p_paid_on, p_method);
    end loop;
    return total;
  end if;
  raise exception 'bad_mode';
end $$;
revoke all on function allocate_to_planner_items(uuid, numeric, date, text, text, uuid[], jsonb) from public, anon, authenticated;

-- El planner confirma un abono avisado y decide a dónde va; lo que no aplique queda como saldo a favor
create function resolve_account_payment(p_id uuid, p_mode text, p_allocation jsonb default null, p_response text default null)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  r change_requests;
  c jsonb;
  amount numeric;
  paid date;
  applied numeric;
  items uuid[];
begin
  select * into r from change_requests where id = p_id for update;
  if not found or not is_member(r.wedding_id) then
    raise exception 'request_not_found';
  end if;
  if not (is_planner(r.wedding_id) and can_manage(r.wedding_id)) then
    raise exception 'not_allowed';
  end if;
  if r.status <> 'pending' or r.kind <> 'account_payment' then
    raise exception 'request_not_pending';
  end if;

  c := r.changes;
  amount := (c->>'amount')::numeric;
  paid := coalesce((c->>'paid_on')::date, current_date);
  if c ? 'items' and jsonb_array_length(c->'items') > 0 then
    items := array(select (jsonb_array_elements_text(c->'items'))::uuid);
  end if;
  applied := allocate_to_planner_items(r.wedding_id, amount, paid, c->>'method', p_mode, items, p_allocation);

  if amount - applied > 0 then
    insert into wedding_credits (wedding_id, amount, remaining, paid_on, method, receipt_path, receipt_name, receipt_mime, request_id)
    values (r.wedding_id, amount - applied, amount - applied, paid, nullif(trim(c->>'method'), ''),
            c->>'receipt_path', c->>'receipt_name', c->>'receipt_mime', p_id);
  end if;

  update change_requests set
    status = 'approved', response = nullif(trim(p_response), ''), resolved_by = auth.uid(), resolved_at = now()
  where id = p_id;
  return amount - applied;
end $$;
revoke all on function resolve_account_payment(uuid, text, jsonb, text) from public, anon;
grant execute on function resolve_account_payment(uuid, text, jsonb, text) to authenticated;

-- Aplicar (todo o parte de) un saldo a favor
create function apply_wedding_credit(p_credit uuid, p_mode text, p_allocation jsonb default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  cr wedding_credits;
  applied numeric;
begin
  select * into cr from wedding_credits where id = p_credit for update;
  if not found or not (is_planner(cr.wedding_id) and can_manage(cr.wedding_id)) then
    raise exception 'not_allowed';
  end if;
  if p_mode = 'credit' then
    raise exception 'bad_mode';
  end if;
  applied := allocate_to_planner_items(cr.wedding_id, cr.remaining, cr.paid_on, cr.method, p_mode, null, p_allocation);
  update wedding_credits set remaining = remaining - applied where id = p_credit;
  return cr.remaining - applied;
end $$;
revoke all on function apply_wedding_credit(uuid, text, jsonb) from public, anon;
grant execute on function apply_wedding_credit(uuid, text, jsonb) to authenticated;
