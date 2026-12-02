-- Separar pagos por quién paga (pareja o tercero) para poder mostrar
-- pendiente de la pareja y pendiente de terceros por separado en el tablero.

alter table payments
  add column payer_type text not null default 'couple' check (payer_type in ('couple','third_party'));

create or replace view item_totals with (security_invoker = true) as
select i.id, i.wedding_id, i.concept, i.category, i.covered_by,
       t.total,
       least(i.covered_amount, t.total)           as covered,
       t.total - least(i.covered_amount, t.total) as couple_share,
       coalesce(sum(p.amount) filter (where p.paid_on is not null), 0) as paid,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'couple'), 0) as paid_by_couple,
       coalesce(sum(p.amount) filter (where p.paid_on is not null and p.payer_type = 'third_party'), 0) as paid_by_third_party
from budget_items i
join weddings w on w.id = i.wedding_id
cross join lateral (
  select case i.pricing_model
           when 'per_guest' then i.amount * coalesce(w.guest_estimate, 0)
           else i.amount end as total
) t
left join payments p on p.item_id = i.id
group by i.id, w.guest_estimate, t.total;
