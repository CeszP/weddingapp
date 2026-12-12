-- Fase 5: luna de miel (presupuesto aparte) y documentos de los gastos (comprobantes y contratos).

-- Luna de miel ------------------------------------------------------------
-- Los gastos del viaje usan las mismas tablas que los de la boda (pagos, terceros,
-- vencimientos); scope los separa. Una reserva lleva folio y fecha del servicio.
alter table budget_items
  add column scope text not null default 'wedding' check (scope in ('wedding','honeymoon')),
  add column booking_ref text,     -- folio / número de confirmación
  add column service_date date;    -- fecha del vuelo, check-in, tour...

create index budget_items_wedding_scope_idx on budget_items (wedding_id, scope);

alter table weddings
  add column honeymoon_destination text,
  add column honeymoon_start date,
  add column honeymoon_end date,
  add column honeymoon_budget numeric(12,2);

-- Misma vista de totales, con scope al final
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

-- Pendientes del viaje
create table honeymoon_tasks (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  title text not null,
  due_date date,
  done_at timestamptz,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create index honeymoon_tasks_wedding_idx on honeymoon_tasks (wedding_id);
alter table honeymoon_tasks enable row level security;
create policy ht_all on honeymoon_tasks for all to authenticated
  using (is_member(wedding_id)) with check (is_member(wedding_id));

-- Sugerencias para no empezar en blanco: se agregan una sola vez al crear la boda
-- (y aquí a las bodas que ya existen). Se pueden editar o borrar.
create function add_default_honeymoon_tasks(w uuid) returns void
language sql security definer set search_path = public as $$
  insert into honeymoon_tasks (wedding_id, title, position)
  select w, t.title, t.pos
  from (values
    ('Revisar que los pasaportes sigan vigentes al regresar', 1),
    ('Revisar requisitos de entrada del destino (visa, vacunas)', 2),
    ('Contratar seguro de viaje', 3),
    ('Avisar al banco del viaje para que no bloqueen las tarjetas', 4),
    ('Conseguir efectivo en la moneda del destino', 5),
    ('Activar datos o roaming en el celular', 6),
    ('Descargar reservas y boletos en el celular', 7),
    ('Hacer la maleta', 8)
  ) as t(title, pos)
$$;

revoke execute on function add_default_honeymoon_tasks(uuid) from public, anon, authenticated;

create function weddings_default_honeymoon_tasks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform add_default_honeymoon_tasks(new.id);
  return new;
end $$;

create trigger weddings_honeymoon_tasks after insert on weddings
  for each row execute function weddings_default_honeymoon_tasks();

select add_default_honeymoon_tasks(id) from weddings;

-- Documentos ------------------------------------------------------------
-- Archivos de un gasto: contratos (cada versión se guarda), cotizaciones, recibos.
-- Con payment_id es el comprobante de ese pago.
create table attachments (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  item_id uuid not null references budget_items on delete cascade,
  payment_id uuid references payments on delete cascade,
  kind text not null default 'other' check (kind in ('receipt','contract','quote','other')),
  name text not null,              -- nombre del archivo como lo subieron
  note text,                       -- "firmado", "con cambios en el menú"...
  path text not null unique,       -- ruta en Storage (bucket documents)
  size int,
  mime text,
  uploaded_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create index attachments_item_idx on attachments (item_id);
alter table attachments enable row level security;
create policy at_all on attachments for all to authenticated
  using (is_member(wedding_id)) with check (is_member(wedding_id));

-- Bucket privado: solo los miembros de la boda pueden ver sus archivos (con links temporales).
-- Ruta: <wedding_id>/<item_id>/<archivo>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy docs_sel on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy docs_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy docs_del on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
