-- Fase 3: mesas.
-- Cada persona con nombre tiene su mesa (guests.table_id). Los acompañantes sin nombre
-- se sientan donde está su familia (guest_groups.table_id). Así una familia puede ir
-- completa en una mesa o separada en varias.

create table seating_tables (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  name text not null,
  seats int not null default 10 check (seats between 1 and 100),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (wedding_id, id)
);

create index seating_tables_wedding_idx on seating_tables (wedding_id);

alter table seating_tables enable row level security;
create policy st_all on seating_tables for all to authenticated
  using (is_member(wedding_id)) with check (is_member(wedding_id));

-- La mesa debe ser de la misma boda. Si se borra la mesa, sus personas quedan sin mesa.
alter table guest_groups add column table_id uuid;
alter table guest_groups add constraint guest_groups_table_fk
  foreign key (wedding_id, table_id) references seating_tables (wedding_id, id) on delete set null (table_id);

alter table guests add column table_id uuid;
alter table guests add constraint guests_table_fk
  foreign key (wedding_id, table_id) references seating_tables (wedding_id, id) on delete set null (table_id);

create index guests_table_idx on guests (table_id);

-- Una persona nueva (la nombra la pareja o la familia al confirmar) llega a la mesa de su familia
create function guests_default_table() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.table_id is null then
    select table_id into new.table_id from guest_groups where id = new.group_id;
  end if;
  return new;
end $$;

create trigger guests_default_table before insert on guests
  for each row execute function guests_default_table();
