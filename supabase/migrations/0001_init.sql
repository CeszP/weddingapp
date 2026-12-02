-- Fase 1: presupuesto y pagos. Genérico: sirve para cualquier boda.

create table weddings (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date,
  guest_estimate int,
  total_budget numeric(12,2),          -- presupuesto de la pareja (lo que les toca pagar)
  currency text not null default 'MXN',
  created_by uuid not null default auth.uid() references auth.users,
  created_at timestamptz default now()
);

create table wedding_members (
  wedding_id uuid references weddings on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null default 'owner',
  primary key (wedding_id, user_id)
);

create table budget_items (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  concept text not null,
  category text,
  vendor text,
  pricing_model text not null default 'fixed' check (pricing_model in ('fixed','per_guest')),
  amount numeric(12,2),                -- total si es fixed; precio por invitado si es per_guest
  covered_by text,                     -- quién cubre una parte: 'padrinos', 'mamá'...
  covered_amount numeric(12,2) not null default 0,
  settle_days_before_event int,        -- ej. 15: liquidar N días antes del evento
  notes text
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  item_id uuid not null references budget_items on delete cascade,
  amount numeric(12,2) not null,
  kind text not null default 'abono' check (kind in ('apartado','abono','liquidacion')),
  due_date date,
  paid_on date,                        -- null = pendiente
  paid_by text,
  method text,
  receipt_url text,
  notes text
);

-- Seguridad ------------------------------------------------------------
create function is_member(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w and user_id = auth.uid())
$$;

create function add_creator_as_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into wedding_members (wedding_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end $$;

create trigger weddings_owner after insert on weddings
  for each row execute function add_creator_as_owner();

alter table weddings enable row level security;
alter table wedding_members enable row level security;
alter table budget_items enable row level security;
alter table payments enable row level security;

create policy w_sel on weddings for select to authenticated using (created_by = auth.uid() or is_member(id));
create policy w_ins on weddings for insert to authenticated with check (created_by = auth.uid());
create policy w_upd on weddings for update to authenticated using (is_member(id)) with check (is_member(id));
create policy w_del on weddings for delete to authenticated using (is_member(id));
create policy m_sel on wedding_members for select to authenticated using (user_id = auth.uid() or is_member(wedding_id));
create policy i_all on budget_items for all to authenticated using (is_member(wedding_id)) with check (is_member(wedding_id));
create policy p_all on payments for all to authenticated using (is_member(wedding_id)) with check (is_member(wedding_id));

-- Vista del tablero ------------------------------------------------------
create view item_totals with (security_invoker = true) as
select i.id, i.wedding_id, i.concept, i.category, i.covered_by,
       t.total,
       least(i.covered_amount, t.total)           as covered,
       t.total - least(i.covered_amount, t.total) as couple_share,
       coalesce(sum(p.amount) filter (where p.paid_on is not null), 0) as paid
from budget_items i
join weddings w on w.id = i.wedding_id
cross join lateral (
  select case i.pricing_model
           when 'per_guest' then i.amount * coalesce(w.guest_estimate, 0)
           else i.amount end as total
) t
left join payments p on p.item_id = i.id
group by i.id, w.guest_estimate, t.total;
