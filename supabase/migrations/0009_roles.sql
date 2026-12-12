-- Roles: pareja y wedding planner.
-- Boda independiente: la crea la pareja y ella decide todo.
-- Boda con planner (weddings.planner_id): el planner la organiza; la pareja ve todo lo del
-- evento, pero lo que maneja el planner no lo puede cambiar directamente.
-- Dinero: cada gasto tiene dueño (owner). El planner no ve los montos de los gastos de la pareja
-- (salvo que los comparta), ni su presupuesto, ni lo que ponen terceros en esos gastos, ni la
-- luna de miel. La pareja nunca ve el costo interno del planner.

-- Cuenta de negocio del planner ---------------------------------------------
create table planner_profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  business_name text not null check (length(trim(business_name)) > 0),
  created_at timestamptz not null default now()
);

alter table weddings add column planner_id uuid references auth.users on delete set null;

-- Roles ------------------------------------------------------------------
update wedding_members set role = 'couple' where role in ('owner', 'member');
alter table wedding_members alter column role set default 'couple';
alter table wedding_members add constraint wedding_members_role_check check (role in ('couple', 'planner'));

create function is_couple(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w and user_id = auth.uid() and role = 'couple')
$$;

create function is_planner(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w and user_id = auth.uid() and role = 'planner')
$$;

-- Quien organiza: el planner si la boda tiene uno; si no, la pareja
create function can_manage(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when (select planner_id from weddings where id = w) is null then is_couple(w) else is_planner(w) end
$$;

-- Quien organiza puede quitar a otros (antes: solo quien creó la boda). La pareja también puede
-- quitar a su planner, y el planner puede salirse; la boda vuelve a ser independiente.
drop policy m_del on wedding_members;
create policy m_del on wedding_members for delete to authenticated using (
  (user_id <> auth.uid() and (can_manage(wedding_id) or (role = 'planner' and is_couple(wedding_id))))
  or (user_id = auth.uid() and role = 'planner')
);
drop function is_owner(uuid);

alter table planner_profiles enable row level security;
-- Cada planner ve y edita su perfil; la pareja ve el nombre del negocio de su planner
create policy pp_sel on planner_profiles for select to authenticated using (
  user_id = auth.uid()
  or exists (select 1 from weddings w where w.planner_id = planner_profiles.user_id and is_member(w.id))
);
create policy pp_ins on planner_profiles for insert to authenticated with check (user_id = auth.uid());
create policy pp_upd on planner_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Bodas ------------------------------------------------------------------
-- Quien la creó la ve mientras se inserta (aún sin miembros); si después sale, ya no.
create function has_members(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w)
$$;
drop policy w_sel on weddings;
create policy w_sel on weddings for select to authenticated
  using (is_member(id) or (created_by = auth.uid() and not has_members(id)));
-- Un planner (con cuenta de negocio) puede crear bodas de sus clientes
drop policy w_ins on weddings;
create policy w_ins on weddings for insert to authenticated with check (
  created_by = auth.uid()
  and (planner_id is null or (planner_id = auth.uid() and exists (select 1 from planner_profiles where user_id = auth.uid())))
);
-- Fecha, nombre e invitados los cambia quien organiza (los gastos por invitado dependen de eso)
drop policy w_upd on weddings;
create policy w_upd on weddings for update to authenticated using (can_manage(id)) with check (can_manage(id));
-- Borrarla: la pareja siempre; el planner solo si la pareja aún no ha entrado (es su información)
create function has_couple(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w and role = 'couple')
$$;
drop policy w_del on weddings;
create policy w_del on weddings for delete to authenticated
  using (is_couple(id) or (is_planner(id) and not has_couple(id)));

-- planner_id solo cambia por las funciones de abajo
create function weddings_guard_planner() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.planner_id is distinct from old.planner_id
     and coalesce(current_setting('lazo.planner_change', true), '') <> 'on' then
    raise exception 'planner_change_not_allowed';
  end if;
  return new;
end $$;
create trigger weddings_guard_planner before update on weddings
  for each row execute function weddings_guard_planner();

-- Datos privados de la pareja (presupuesto y luna de miel) ----------------------
create table wedding_private (
  wedding_id uuid primary key references weddings on delete cascade,
  total_budget numeric(12,2),
  share_budget boolean not null default false, -- ¿el planner puede ver el presupuesto?
  honeymoon_destination text,
  honeymoon_start date,
  honeymoon_end date,
  honeymoon_budget numeric(12,2)
);

insert into wedding_private (wedding_id, total_budget, honeymoon_destination, honeymoon_start, honeymoon_end, honeymoon_budget)
select id, total_budget, honeymoon_destination, honeymoon_start, honeymoon_end, honeymoon_budget from weddings;

alter table wedding_private enable row level security;
create policy wp_sel on wedding_private for select to authenticated using (is_couple(wedding_id));
create policy wp_upd on wedding_private for update to authenticated
  using (is_couple(wedding_id)) with check (is_couple(wedding_id));

-- El planner solo ve el presupuesto si la pareja lo comparte
create function shared_budget(w uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select p.total_budget from wedding_private p where p.wedding_id = w and p.share_budget and is_member(w)
$$;

-- Al crear la boda: quien la crea entra con su rol y se abre su fila privada.
-- (Copia las columnas viejas mientras existan; se quitan en la siguiente migración.)
create or replace function add_creator_as_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into wedding_members (wedding_id, user_id, role)
  values (new.id, new.created_by, case when new.planner_id is not null then 'planner' else 'couple' end);
  insert into wedding_private (wedding_id, total_budget, honeymoon_destination, honeymoon_start, honeymoon_end, honeymoon_budget)
  values (new.id, new.total_budget, new.honeymoon_destination, new.honeymoon_start, new.honeymoon_end, new.honeymoon_budget);
  return new;
end $$;

-- Gastos -------------------------------------------------------------------
alter table budget_items
  add column owner text not null default 'couple' check (owner in ('couple', 'planner')),
  add column share_amounts boolean not null default false; -- gasto de la pareja visible para el planner

-- El dueño lo decide el servidor: lo que crea el planner es del planner. No cambia después
-- (salvo cuando sale el planner; ver wedding_members_planner_left).
create function budget_items_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.owner := case when is_planner(new.wedding_id) then 'planner' else 'couple' end;
  else
    new.wedding_id := old.wedding_id;
    new.scope := old.scope;
    if coalesce(current_setting('lazo.planner_change', true), '') <> 'on' then
      new.owner := old.owner;
    end if;
  end if;
  if new.owner = 'planner' then
    new.share_amounts := false;
  end if;
  return new;
end $$;
create trigger budget_items_owner before insert or update on budget_items
  for each row execute function budget_items_owner();

-- 'edit', 'view' o null: qué puede hacer la persona con un gasto (y sus pagos y documentos)
create function item_access(item uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when is_couple(i.wedding_id) and i.owner = 'couple' then 'edit'
    when is_planner(i.wedding_id) and i.owner = 'planner' then 'edit'
    when is_couple(i.wedding_id) then 'view'
    when is_planner(i.wedding_id) and i.scope = 'wedding' and i.share_amounts then 'view'
  end
  from budget_items i where i.id = item
$$;

drop policy i_all on budget_items;
create policy bi_sel on budget_items for select to authenticated using (
  is_couple(wedding_id)
  or (is_planner(wedding_id) and scope = 'wedding' and (owner = 'planner' or share_amounts))
);
create policy bi_ins on budget_items for insert to authenticated with check (
  is_couple(wedding_id) or (is_planner(wedding_id) and scope = 'wedding')
);
create policy bi_upd on budget_items for update to authenticated
  using (item_access(id) = 'edit') with check (is_member(wedding_id));
create policy bi_del on budget_items for delete to authenticated using (item_access(id) = 'edit');

drop policy p_all on payments;
create policy p_sel on payments for select to authenticated using (item_access(item_id) is not null);
create policy p_ins on payments for insert to authenticated with check (item_access(item_id) = 'edit');
create policy p_upd on payments for update to authenticated
  using (item_access(item_id) = 'edit') with check (item_access(item_id) = 'edit');
create policy p_del on payments for delete to authenticated using (item_access(item_id) = 'edit');

drop policy at_all on attachments;
create policy at_sel on attachments for select to authenticated using (item_access(item_id) is not null);
create policy at_ins on attachments for insert to authenticated with check (item_access(item_id) = 'edit');
create policy at_del on attachments for delete to authenticated using (item_access(item_id) = 'edit');

-- Los archivos siguen la misma regla que su gasto: <wedding_id>/<item_id>/<archivo>
drop policy docs_sel on storage.objects;
drop policy docs_ins on storage.objects;
drop policy docs_del on storage.objects;
create policy docs_sel on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.item_access(((storage.foldername(name))[2])::uuid) is not null);
create policy docs_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.item_access(((storage.foldername(name))[2])::uuid) = 'edit');
create policy docs_del on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.item_access(((storage.foldername(name))[2])::uuid) = 'edit');

-- Costo interno del planner: solo él lo ve
create table planner_item_costs (
  item_id uuid primary key references budget_items on delete cascade,
  wedding_id uuid not null references weddings on delete cascade,
  internal_cost numeric(12,2),
  updated_at timestamptz not null default now()
);
alter table planner_item_costs enable row level security;
create policy pic_all on planner_item_costs for all to authenticated
  using (is_planner(wedding_id)) with check (is_planner(wedding_id) and item_access(item_id) = 'edit');

-- Lo que el planner sí ve de los gastos privados de la pareja: qué es, con quién y cuándo
create function couple_items_overview(w uuid)
returns table (id uuid, concept text, category text, vendor text, service_date date)
language sql stable security definer set search_path = public as $$
  select i.id, i.concept, i.category, i.vendor, i.service_date
  from budget_items i
  where i.wedding_id = w and i.scope = 'wedding' and i.owner = 'couple' and not i.share_amounts and is_planner(w)
  order by i.concept
$$;

-- La luna de miel es solo de la pareja
drop policy ht_all on honeymoon_tasks;
create policy ht_all on honeymoon_tasks for all to authenticated
  using (is_couple(wedding_id)) with check (is_couple(wedding_id));

-- Invitaciones de acceso con rol ------------------------------------------------
alter table wedding_invites add column role text not null default 'couple' check (role in ('couple', 'planner'));

drop function create_wedding_invite(uuid);
-- Un link activo por rol. Al planner solo lo invita la pareja de una boda que aún no tiene planner.
create function create_wedding_invite(w uuid, p_role text default 'couple') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_token uuid;
begin
  if not is_member(w) then
    raise exception 'not_member';
  end if;
  if p_role not in ('couple', 'planner') then
    raise exception 'invalid_role';
  end if;
  if p_role = 'planner' and (not is_couple(w) or (select planner_id from weddings where id = w) is not null) then
    raise exception 'planner_invite_not_allowed';
  end if;
  delete from wedding_invites where wedding_id = w and accepted_at is null and role = p_role;
  insert into wedding_invites (wedding_id, created_by, role) values (w, auth.uid(), p_role)
  returning token into new_token;
  return new_token;
end $$;

drop function invite_info(uuid);
create function invite_info(p_token uuid)
returns table (wedding_id uuid, wedding_name text, status text, role text, planner_name text)
language sql stable security definer set search_path = public as $$
  select case when is_member(i.wedding_id) then i.wedding_id end,
         w.name,
         case when is_member(i.wedding_id) then 'member'
              when i.accepted_at is not null then 'used'
              when i.expires_at < now() then 'expired'
              else 'valid' end,
         i.role,
         (select business_name from planner_profiles where user_id = w.planner_id)
  from wedding_invites i
  join weddings w on w.id = i.wedding_id
  where i.token = p_token
$$;

-- Acepta el link con su rol. Si entra un planner, toma la organización: sus gastos nuevos y lo
-- cerrado pasan por su aprobación. Necesita cuenta de negocio.
create or replace function accept_wedding_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv wedding_invites;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into inv from wedding_invites where token = p_token for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  if is_member(inv.wedding_id) then
    return inv.wedding_id;
  end if;
  if inv.accepted_at is not null then
    raise exception 'invite_used';
  end if;
  if inv.expires_at < now() then
    raise exception 'invite_expired';
  end if;

  if inv.role = 'planner' then
    if not exists (select 1 from planner_profiles where user_id = auth.uid()) then
      raise exception 'planner_profile_required';
    end if;
    if (select planner_id from weddings where id = inv.wedding_id) is not null then
      raise exception 'planner_invite_not_allowed';
    end if;
    perform set_config('lazo.planner_change', 'on', true);
    update weddings set planner_id = auth.uid() where id = inv.wedding_id;
  end if;

  insert into wedding_members (wedding_id, user_id, role) values (inv.wedding_id, auth.uid(), inv.role);
  update wedding_invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.wedding_id;
end $$;

-- Si sale el planner, la boda vuelve a ser independiente y sus gastos pasan a la pareja
create function wedding_members_planner_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'planner' then
    perform set_config('lazo.planner_change', 'on', true);
    update weddings set planner_id = null where id = old.wedding_id and planner_id = old.user_id;
    update budget_items set owner = 'couple' where wedding_id = old.wedding_id and owner = 'planner';
    delete from planner_item_costs where wedding_id = old.wedding_id;
  end if;
  return old;
end $$;
create trigger wedding_members_planner_left after delete on wedding_members
  for each row execute function wedding_members_planner_left();

drop function wedding_people(uuid);
create function wedding_people(w uuid)
returns table (user_id uuid, email text, role text, is_creator boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, u.email::text, m.role, m.user_id = wd.created_by
  from wedding_members m
  join auth.users u on u.id = m.user_id
  join weddings wd on wd.id = m.wedding_id
  where m.wedding_id = w and is_member(w)
  order by m.role = 'planner' desc, m.user_id = wd.created_by desc, u.email
$$;

revoke execute on function
  is_couple(uuid), is_planner(uuid), can_manage(uuid), has_members(uuid), has_couple(uuid), item_access(uuid), shared_budget(uuid),
  couple_items_overview(uuid), create_wedding_invite(uuid, text), accept_wedding_invite(uuid), wedding_people(uuid)
  from public, anon;
grant execute on function
  is_couple(uuid), is_planner(uuid), can_manage(uuid), has_members(uuid), has_couple(uuid), item_access(uuid), shared_budget(uuid),
  couple_items_overview(uuid), create_wedding_invite(uuid, text), accept_wedding_invite(uuid), wedding_people(uuid)
  to authenticated;
grant execute on function invite_info(uuid) to anon, authenticated;
