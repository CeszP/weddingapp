-- Abono a cuenta: si el abono cubre un pago agendado, ese pago se descuenta exactamente (se recorta o se quita),
-- aunque al gasto todavía le falte. Antes solo se recortaba lo agendado que pasaba de lo que faltaba,
-- y un pago agendado ya cubierto seguía apareciendo en Vencimientos.

create or replace function plan_account_payment(p_wedding uuid, p_items uuid[], p_amount numeric default null)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  event date;
  r record;
  s record;
  left_amt numeric;
  a numeric;
  dues jsonb := '[]'::jsonb;
  sorted jsonb;
  d jsonb;
  rest numeric;
  parts jsonb := '[]'::jsonb;
  alloc jsonb;
  total numeric := 0;
begin
  select event_date into event from weddings where id = p_wedding;

  for r in
    select i.id, i.concept, i.settle_days_before_event,
           greatest(coalesce(t.couple_share, 0) - coalesce(t.paid_by_couple, 0), 0) as remaining
    from budget_items i
    join item_totals t on t.id = i.id
    where i.wedding_id = p_wedding and i.id = any(p_items) and i.scope = 'wedding' and i.pricing_model <> 'open'
  loop
    left_amt := r.remaining;
    -- Primero lo agendado (hasta lo que de verdad falta), cada uno con su pago para poder descontarlo
    for s in
      select id, due_date, amount from payments
      where item_id = r.id and paid_on is null and payer_type = 'couple'
      order by due_date nulls last, amount
    loop
      exit when left_amt <= 0;
      a := least(s.amount, left_amt);
      dues := dues || jsonb_build_object('item_id', r.id, 'concept', r.concept, 'due', s.due_date, 'amount', a,
                                         'payment_id', s.id);
      left_amt := left_amt - a;
    end loop;
    -- Luego la liquidación del gasto
    if left_amt > 0 then
      dues := dues || jsonb_build_object(
        'item_id', r.id, 'concept', r.concept, 'amount', left_amt,
        'due', case when r.settle_days_before_event is not null and event is not null
                    then event - r.settle_days_before_event end);
    end if;
  end loop;

  select coalesce(jsonb_agg(x order by (x->>'due')::date nulls last, x->>'concept'), '[]'::jsonb)
  into sorted from jsonb_array_elements(dues) x;
  select coalesce(sum((x->>'amount')::numeric), 0) into total from jsonb_array_elements(sorted) x;

  if p_amount is null then
    return jsonb_build_object('total_due', total, 'dues', sorted, 'parts', '[]'::jsonb, 'allocation', '[]'::jsonb);
  end if;

  -- Reparto: se cubre cada vencimiento en orden hasta que se acaba el abono
  rest := p_amount;
  for d in select * from jsonb_array_elements(sorted) loop
    exit when rest <= 0;
    a := least((d->>'amount')::numeric, rest);
    parts := parts || (d || jsonb_build_object('amount', a));
    rest := rest - a;
  end loop;

  -- Para mostrar: una línea por gasto, en el orden en que se cubrió
  select coalesce(jsonb_agg(jsonb_build_object('item_id', item_id, 'concept', concept, 'due', due, 'amount', amount)
                            order by ord), '[]'::jsonb)
  into alloc
  from (
    select x->>'item_id' as item_id, min(x->>'concept') as concept, min(x->>'due') as due,
           sum((x->>'amount')::numeric) as amount, min(n) as ord
    from jsonb_array_elements(parts) with ordinality as e(x, n)
    group by x->>'item_id'
  ) g;

  return jsonb_build_object('total_due', total, 'dues', sorted, 'parts', parts, 'allocation', alloc);
end $$;

create or replace function apply_account_payment(
  p_wedding uuid, p_items uuid[], p_amount numeric, p_paid_on date, p_method text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  plan jsonb;
  part jsonb;
  account uuid := gen_random_uuid();
  pid uuid;
  covered numeric;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;
  plan := plan_account_payment(p_wedding, p_items, p_amount);
  if p_amount > (plan->>'total_due')::numeric then
    raise exception 'exceeds_balance';
  end if;

  -- Un pago por gasto, todos con el mismo abono
  for part in select * from jsonb_array_elements(plan->'allocation') loop
    insert into payments (wedding_id, item_id, amount, kind, paid_on, payer_type, method, account_payment_id)
    values (p_wedding, (part->>'item_id')::uuid, (part->>'amount')::numeric, 'abono',
            coalesce(p_paid_on, current_date), 'couple', nullif(trim(p_method), ''), account);
  end loop;

  -- Los pagos agendados que el abono cubrió ya no están pendientes: se recortan o se quitan
  for part in select * from jsonb_array_elements(plan->'parts') where value ? 'payment_id' loop
    pid := (part->>'payment_id')::uuid;
    covered := (part->>'amount')::numeric;
    delete from payments where id = pid and paid_on is null and amount <= covered;
    if not found then
      update payments set amount = amount - covered where id = pid and paid_on is null;
    end if;
  end loop;

  return account;
end $$;
