-- Dos solicitudes nuevas de la pareja a su planner:
-- item_delete: quitar un servicio del planner (p. ej. se arrepintieron o ya no les alcanza).
--   Al aprobarlo se borra el servicio con sus pagos; la solicitud queda en el historial.
-- account_payment: "le abonamos tanto al total". La pareja no registra pagos en servicios del planner;
--   avisa el abono y, cuando el planner lo confirma, se reparte igual que un abono a cuenta.

alter table change_requests drop constraint change_requests_kind_check;
alter table change_requests add constraint change_requests_kind_check
  check (kind in ('item_update', 'item_new', 'area_note', 'menu_choice', 'item_delete', 'account_payment'));

drop policy cr_ins on change_requests;
create policy cr_ins on change_requests for insert to authenticated with check (
  is_couple(wedding_id)
  and requested_by = auth.uid()
  and status = 'pending'
  and response is null and resolved_by is null and resolved_at is null
  and (select planner_id from weddings where id = wedding_id) is not null
  and case
    when kind in ('item_update', 'item_delete') then exists (
      select 1 from budget_items i
      where i.id = item_id and i.wedding_id = change_requests.wedding_id and i.owner = 'planner'
    )
    else item_id is null
  end
);

create or replace function resolve_change_request(p_id uuid, p_approve boolean, p_response text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r change_requests;
  c jsonb;
  new_item uuid;
  dish uuid;
  items uuid[];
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
  elsif p_approve and r.kind = 'item_delete' then
    -- La solicitud se suelta del servicio antes de borrarlo (si no, se borraría con él)
    update change_requests set item_id = null where id = p_id;
    delete from budget_items where id = r.item_id and wedding_id = r.wedding_id and owner = 'planner';
    if not found then
      raise exception 'item_not_found';
    end if;
  elsif p_approve and r.kind = 'account_payment' then
    -- Solo servicios del planner de esta boda; se reparte con lo que falte al confirmarlo
    select array_agg(i.id) into items
    from budget_items i
    where i.wedding_id = r.wedding_id and i.owner = 'planner'
      and i.id in (select (jsonb_array_elements_text(c->'items'))::uuid);
    if items is null then
      raise exception 'item_not_found';
    end if;
    perform apply_account_payment(r.wedding_id, items, (c->>'amount')::numeric,
                                  coalesce((c->>'paid_on')::date, current_date), c->>'method');
  end if;
  -- area_note: aprobar solo la marca como atendida

  update change_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    response = nullif(trim(p_response), ''),
    resolved_by = auth.uid(),
    resolved_at = now(),
    item_id = case when r.kind = 'item_delete' and p_approve then null else coalesce(new_item, item_id) end
  where id = p_id;
end $$;
