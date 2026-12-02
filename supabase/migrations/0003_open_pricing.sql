-- Gastos acumulativos ('open'): sin monto cerrado, se van sumando compras/pagos.
-- amount = estimado opcional. Total = el mayor entre el estimado y la suma de pagos (pagados o agendados).

alter table budget_items drop constraint budget_items_pricing_model_check;
alter table budget_items
  add constraint budget_items_pricing_model_check check (pricing_model in ('fixed','per_guest','open'));

comment on column budget_items.amount is
  'fixed: total · per_guest: precio por invitado · open: estimado (opcional)';

create or replace view item_totals with (security_invoker = true) as
select i.id, i.wedding_id, i.concept, i.category, i.covered_by,
       t.total,
       least(i.covered_amount, t.total) as covered,
       t.total - least(i.covered_amount, t.total) as couple_share,
       coalesce(sum(p.amount) filter (where p.paid_on is not null), 0) as paid,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'couple'), 0) as paid_by_couple,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'third_party'), 0) as paid_by_third_party
from budget_items i
join weddings w on w.id = i.wedding_id
cross join lateral (
  select case i.pricing_model
           when 'per_guest' then i.amount * coalesce(w.guest_estimate, 0)
           when 'open' then greatest(
             coalesce(i.amount, 0),
             (select coalesce(sum(p2.amount), 0) from payments p2 where p2.item_id = i.id)
           )
           else i.amount
         end as total
) t
left join payments p on p.item_id = i.id
group by i.id, w.guest_estimate, t.total;
