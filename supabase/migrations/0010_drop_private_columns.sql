-- Roles, paso 2: el presupuesto de la pareja y la luna de miel ya viven en wedding_private
-- (0009 los copió y la app ya los lee de ahí). Se quitan de weddings para que el planner,
-- que sí puede leer la boda, no pueda verlos.

create or replace function add_creator_as_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into wedding_members (wedding_id, user_id, role)
  values (new.id, new.created_by, case when new.planner_id is not null then 'planner' else 'couple' end);
  insert into wedding_private (wedding_id) values (new.id);
  return new;
end $$;

alter table weddings
  drop column total_budget,
  drop column honeymoon_destination,
  drop column honeymoon_start,
  drop column honeymoon_end,
  drop column honeymoon_budget;
