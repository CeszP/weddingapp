-- Solicitudes de cambio: en una boda con planner, la pareja no edita los servicios del planner;
-- pide el cambio y el planner lo aprueba (se aplica solo) o lo rechaza con un motivo.
-- Genérico por "kind": los cierres (invitados, banquete) usarán la misma tabla.

create table change_requests (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  kind text not null check (kind in ('item_update', 'item_new')),
  item_id uuid references budget_items on delete cascade,
  changes jsonb not null default '{}', -- campos propuestos
  before jsonb,                        -- cómo estaban al pedirlo (para mostrar el antes → después)
  message text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  response text,
  requested_by uuid default auth.uid() references auth.users on delete set null,
  resolved_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (kind <> 'item_update' or item_id is not null)
);

create index change_requests_wedding_idx on change_requests (wedding_id, status);

alter table change_requests enable row level security;

create policy cr_sel on change_requests for select to authenticated using (is_member(wedding_id));
-- La pareja pide cambios a servicios del planner (o un servicio nuevo); siempre nace pendiente
create policy cr_ins on change_requests for insert to authenticated with check (
  is_couple(wedding_id)
  and requested_by = auth.uid()
  and status = 'pending'
  and response is null and resolved_by is null and resolved_at is null
  and (select planner_id from weddings where id = wedding_id) is not null
  and case kind
    when 'item_update' then exists (
      select 1 from budget_items i
      where i.id = item_id and i.wedding_id = change_requests.wedding_id and i.owner = 'planner'
    )
    else item_id is null
  end
);
-- Resolver y cancelar van por funciones (sin update/delete directos)

alter publication supabase_realtime add table public.change_requests;

-- El planner aprueba o rechaza. Al aprobar se aplican los campos propuestos.
create function resolve_change_request(p_id uuid, p_approve boolean, p_response text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r change_requests;
  c jsonb;
  new_item uuid;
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
    -- Lo inserta el planner: queda como servicio suyo (trigger de dueño)
    insert into budget_items (wedding_id, scope, concept, category, vendor, pricing_model, amount, settle_days_before_event)
    values (
      r.wedding_id, 'wedding', trim(c->>'concept'), nullif(trim(c->>'category'), ''), nullif(trim(c->>'vendor'), ''),
      coalesce(c->>'pricing_model', 'fixed'), (c->>'amount')::numeric, (c->>'settle_days_before_event')::int
    )
    returning id into new_item;
  end if;

  update change_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    response = nullif(trim(p_response), ''),
    resolved_by = auth.uid(),
    resolved_at = now(),
    item_id = coalesce(new_item, item_id)
  where id = p_id;
end $$;

-- Quien la pidió puede retirarla mientras siga pendiente
create function cancel_change_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update change_requests set status = 'cancelled', resolved_at = now()
  where id = p_id and requested_by = auth.uid() and status = 'pending';
  if not found then
    raise exception 'request_not_pending';
  end if;
end $$;

-- Si sale el planner, lo pendiente ya no tiene quién lo resuelva
create or replace function wedding_members_planner_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'planner' then
    perform set_config('lazo.planner_change', 'on', true);
    update weddings set planner_id = null where id = old.wedding_id and planner_id = old.user_id;
    update budget_items set owner = 'couple' where wedding_id = old.wedding_id and owner = 'planner';
    delete from planner_item_costs where wedding_id = old.wedding_id;
    update change_requests set status = 'cancelled', resolved_at = now()
    where wedding_id = old.wedding_id and status = 'pending';
  end if;
  return old;
end $$;

revoke execute on function resolve_change_request(uuid, boolean, text), cancel_change_request(uuid) from public, anon;
grant execute on function resolve_change_request(uuid, boolean, text), cancel_change_request(uuid) to authenticated;
