-- Abono a cuenta: cuando el proveedor o el planner dice "abonen como puedan al total", la pareja paga sin
-- concepto y el abono se reparte solo entre los gastos de esa cuenta, primero lo que vence antes.
-- Cada parte queda como un pago normal de su gasto (así el tablero y los vencimientos siguen cuadrando),
-- marcado con el mismo account_payment_id para reconocerlo y borrarlo completo.
-- Solo pagos de la pareja y gastos de la boda (no del viaje ni acumulativos).

alter table payments add column account_payment_id uuid;
create index payments_account_payment_idx on payments (account_payment_id) where account_payment_id is not null;

-- Lo que falta en los gastos de una cuenta, en orden de vencimiento: primero los pagos ya agendados
-- (hasta lo que de verdad falta) y luego la liquidación de cada gasto. Si p_amount viene, también
-- dice cómo se repartiría. Corre con los permisos de quien llama: solo ve sus gastos.
create function plan_account_payment(p_wedding uuid, p_items uuid[], p_amount numeric default null)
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
  alloc jsonb := '[]'::jsonb;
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
    for s in
      select due_date, amount from payments
      where item_id = r.id and paid_on is null and payer_type = 'couple'
      order by due_date nulls last, amount
    loop
      exit when left_amt <= 0;
      a := least(s.amount, left_amt);
      dues := dues || jsonb_build_object('item_id', r.id, 'concept', r.concept, 'due', s.due_date, 'amount', a);
      left_amt := left_amt - a;
    end loop;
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

  -- Reparto: se cubre cada vencimiento en orden hasta que se acaba el abono
  if p_amount is not null then
    rest := p_amount;
    for d in select * from jsonb_array_elements(sorted) loop
      exit when rest <= 0;
      a := least((d->>'amount')::numeric, rest);
      alloc := alloc || jsonb_build_object('item_id', d->>'item_id', 'concept', d->>'concept',
                                           'due', d->>'due', 'amount', a);
      rest := rest - a;
    end loop;
    -- Un gasto puede salir varias veces (agendado + liquidación): se junta en una sola parte
    select coalesce(jsonb_agg(jsonb_build_object('item_id', item_id, 'concept', concept, 'due', due, 'amount', amount)
                              order by ord), '[]'::jsonb)
    into alloc
    from (
      select x->>'item_id' as item_id, min(x->>'concept') as concept, min(x->>'due') as due,
             sum((x->>'amount')::numeric) as amount, min(n) as ord
      from jsonb_array_elements(alloc) with ordinality as e(x, n)
      group by x->>'item_id'
    ) g;
  end if;

  return jsonb_build_object('total_due', total, 'dues', sorted, 'allocation', alloc);
end $$;

-- Registra el abono: un pago por gasto con el mismo account_payment_id. Los pagos agendados que el abono
-- ya cubrió se recortan (o se quitan) para que Vencimientos no los siga mostrando.
create function apply_account_payment(
  p_wedding uuid, p_items uuid[], p_amount numeric, p_paid_on date, p_method text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  plan jsonb;
  part jsonb;
  account uuid := gen_random_uuid();
  item uuid;
  remaining numeric;
  s record;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;
  plan := plan_account_payment(p_wedding, p_items, p_amount);
  if p_amount > (plan->>'total_due')::numeric then
    raise exception 'exceeds_balance';
  end if;

  for part in select * from jsonb_array_elements(plan->'allocation') loop
    item := (part->>'item_id')::uuid;
    insert into payments (wedding_id, item_id, amount, kind, paid_on, payer_type, method, account_payment_id)
    values (p_wedding, item, (part->>'amount')::numeric, 'abono', coalesce(p_paid_on, current_date), 'couple',
            nullif(trim(p_method), ''), account);

    -- Lo agendado de este gasto no puede pasar de lo que falta: se recorta desde lo que vence al final
    select greatest(coalesce(t.couple_share, 0) - coalesce(t.paid_by_couple, 0), 0) into remaining
    from item_totals t where t.id = item;
    for s in
      select id, amount from payments
      where item_id = item and paid_on is null and payer_type = 'couple'
      order by due_date desc nulls first, amount desc
    loop
      exit when (select coalesce(sum(amount), 0) from payments
                 where item_id = item and paid_on is null and payer_type = 'couple') <= remaining;
      if (select coalesce(sum(amount), 0) from payments
          where item_id = item and paid_on is null and payer_type = 'couple') - s.amount >= remaining then
        delete from payments where id = s.id;
      else
        update payments set amount = amount - (
          (select coalesce(sum(amount), 0) from payments
           where item_id = item and paid_on is null and payer_type = 'couple') - remaining)
        where id = s.id;
      end if;
    end loop;
  end loop;

  return account;
end $$;
