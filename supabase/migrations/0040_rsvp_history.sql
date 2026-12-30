-- Historial de confirmaciones: cada respuesta de una familia deja una foto (quiénes van, platillos,
-- mensaje). Si una familia que ya había respondido cambia algo, se marca para que la pareja lo vea.

create table rsvp_history (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  group_id uuid not null references guest_groups on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
create index rsvp_history_group on rsvp_history (group_id, created_at desc);

alter table rsvp_history enable row level security;
-- Solo lectura para la boda; las filas las escribe el trigger
create policy rh_select on rsvp_history for select to authenticated using (is_member(wedding_id));

-- Cuándo cambió una respuesta que ya existía; null = nada nuevo que ver
alter table guest_groups add column rsvp_changed_at timestamptz;

create function rsvp_snapshot(p_group uuid, p_status text, p_count int, p_message text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', p_status,
    'attending_count', p_count,
    'message', p_message,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', g.name, 'attending', g.attending, 'dish', m.name, 'notes', g.dietary_notes
      ) order by g.position, g.name)
      from guests g left join menu_options m on m.id = g.menu_option_id
      where g.group_id = p_group
    ), '[]'::jsonb)
  )
$$;
revoke execute on function rsvp_snapshot(uuid, text, int, text) from public, anon, authenticated;

-- submit_rsvp actualiza a las personas y al final pone rsvp_at: ahí se toma la foto
create function guest_groups_rsvp_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  snap jsonb;
  last jsonb;
begin
  if new.rsvp_at is null or new.rsvp_at is not distinct from old.rsvp_at then
    return new;
  end if;
  snap := rsvp_snapshot(new.id, new.rsvp_status, new.attending_count, new.rsvp_message);
  select snapshot into last from rsvp_history where group_id = new.id order by created_at desc limit 1;
  if last is distinct from snap then
    insert into rsvp_history (wedding_id, group_id, snapshot, created_at)
    values (new.wedding_id, new.id, snap, new.rsvp_at);
    if last is not null then
      new.rsvp_changed_at := new.rsvp_at;
    end if;
  end if;
  return new;
end $$;
create trigger guest_groups_rsvp_history before update of rsvp_at on guest_groups
  for each row execute function guest_groups_rsvp_history();

-- Las respuestas que ya existen son el punto de partida del historial
insert into rsvp_history (wedding_id, group_id, snapshot, created_at)
select wedding_id, id, rsvp_snapshot(id, rsvp_status, attending_count, rsvp_message), rsvp_at
from guest_groups
where rsvp_at is not null;
