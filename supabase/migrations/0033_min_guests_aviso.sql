-- Mínimo de invitados: ya no se cobra. Es una condición del proveedor (p. ej. "con menos de 130 no
-- se renta el salón"): lo por invitado se calcula con los invitados reales y la app solo avisa si
-- la boda queda por debajo del mínimo.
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
