-- El planner registra un abono de la pareja a sus servicios: lo reparte solo (lo que vence antes)
-- o lo deja en el fondo sin asignar. Lo que no alcance a aplicarse también queda en el fondo.
create function planner_abono(
  p_wedding uuid, p_items uuid[], p_amount numeric, p_paid_on date, p_method text, p_mode text
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  applied numeric;
  paid date := coalesce(p_paid_on, current_date);
begin
  if not (is_planner(p_wedding) and can_manage(p_wedding)) then
    raise exception 'not_allowed';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;
  if p_mode not in ('auto', 'credit') then
    raise exception 'bad_mode';
  end if;
  applied := allocate_to_planner_items(p_wedding, p_amount, paid, p_method, p_mode, p_items, null);
  if p_amount - applied > 0 then
    insert into wedding_credits (wedding_id, amount, remaining, paid_on, method)
    values (p_wedding, p_amount - applied, p_amount - applied, paid, nullif(trim(p_method), ''));
  end if;
  return p_amount - applied;
end $$;
revoke all on function planner_abono(uuid, uuid[], numeric, date, text, text) from public, anon;
grant execute on function planner_abono(uuid, uuid[], numeric, date, text, text) to authenticated;
