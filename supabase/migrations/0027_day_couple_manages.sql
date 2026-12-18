-- Día de la boda: en las bodas con planner, la pareja también maneja las fotos y el juego de espías
-- (abrir/cerrar, cambiar el link, editar misiones), no solo el planner.
-- Los únicos miembros de una boda son la pareja y su planner, así que basta con ser miembro.

create or replace function set_day_open(p_wedding uuid, p_open boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if not is_member(p_wedding) then
    raise exception 'not_allowed';
  end if;
  if p_open and not is_premium(p_wedding) then
    raise exception 'premium_required';
  end if;
  update weddings set day_open = p_open, day_token = coalesce(day_token, gen_random_uuid())
  where id = p_wedding
  returning day_token into t;
  return t;
end $$;

create or replace function reset_day_token(p_wedding uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid := gen_random_uuid();
begin
  if not is_member(p_wedding) then
    raise exception 'not_allowed';
  end if;
  update weddings set day_token = t where id = p_wedding;
  return t;
end $$;

create or replace function set_spy_open(p_wedding uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_wedding) then
    raise exception 'not_allowed';
  end if;
  if p_open and not is_premium(p_wedding) then
    raise exception 'premium_required';
  end if;
  update weddings set spy_open = p_open where id = p_wedding;
  if p_open then
    perform spy_seed_missions(p_wedding);
  end if;
end $$;

drop policy spy_missions_ins on spy_missions;
drop policy spy_missions_upd on spy_missions;
drop policy spy_missions_del on spy_missions;
create policy spy_missions_ins on spy_missions for insert to authenticated with check (is_member(wedding_id));
create policy spy_missions_upd on spy_missions for update to authenticated
  using (is_member(wedding_id)) with check (is_member(wedding_id));
create policy spy_missions_del on spy_missions for delete to authenticated using (is_member(wedding_id));
