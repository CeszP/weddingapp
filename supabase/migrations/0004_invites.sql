-- Invitar a la pareja (u otra persona que ayude a organizar) a una boda con un link.
-- El link sirve una sola vez y vence en 7 días. Solo hay un link activo por boda:
-- generar uno nuevo invalida el anterior.

create table wedding_invites (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references weddings on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users on delete set null,
  accepted_at timestamptz
);

alter table wedding_invites enable row level security;

-- Los miembros ven y cancelan los links de su boda. Se crean solo con create_wedding_invite().
create policy inv_sel on wedding_invites for select to authenticated using (is_member(wedding_id));
create policy inv_del on wedding_invites for delete to authenticated using (is_member(wedding_id));

create function is_owner(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_members where wedding_id = w and user_id = auth.uid() and role = 'owner')
$$;

-- Quien creó la boda puede quitar a otros miembros (a sí mismo no)
create policy m_del on wedding_members for delete to authenticated
  using (is_owner(wedding_id) and user_id <> auth.uid());

-- Genera un link nuevo y borra los que no se usaron
create function create_wedding_invite(w uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_token uuid;
begin
  if not is_member(w) then
    raise exception 'not_member';
  end if;
  delete from wedding_invites where wedding_id = w and accepted_at is null;
  insert into wedding_invites (wedding_id, created_by) values (w, auth.uid())
  returning token into new_token;
  return new_token;
end $$;

-- Lo que ve quien abre el link (aun sin sesión): nombre de la boda y si el link sirve.
-- El id de la boda solo se revela si ya es miembro.
create function invite_info(p_token uuid)
returns table (wedding_id uuid, wedding_name text, status text)
language sql stable security definer set search_path = public as $$
  select case when is_member(i.wedding_id) then i.wedding_id end,
         w.name,
         case when is_member(i.wedding_id) then 'member'
              when i.accepted_at is not null then 'used'
              when i.expires_at < now() then 'expired'
              else 'valid' end
  from wedding_invites i
  join weddings w on w.id = i.wedding_id
  where i.token = p_token
$$;

-- Acepta el link: agrega al usuario como miembro y marca el link como usado
create function accept_wedding_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv wedding_invites;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into inv from wedding_invites where token = p_token for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  if is_member(inv.wedding_id) then
    return inv.wedding_id;
  end if;
  if inv.accepted_at is not null then
    raise exception 'invite_used';
  end if;
  if inv.expires_at < now() then
    raise exception 'invite_expired';
  end if;

  insert into wedding_members (wedding_id, user_id, role) values (inv.wedding_id, auth.uid(), 'member');
  update wedding_invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.wedding_id;
end $$;

-- Quiénes tienen acceso a la boda, con su correo (solo para miembros)
create function wedding_people(w uuid)
returns table (user_id uuid, email text, role text)
language sql stable security definer set search_path = public as $$
  select m.user_id, u.email::text, m.role
  from wedding_members m
  join auth.users u on u.id = m.user_id
  where m.wedding_id = w and is_member(w)
  order by m.role = 'owner' desc, u.email
$$;

revoke execute on function create_wedding_invite(uuid), accept_wedding_invite(uuid), wedding_people(uuid), is_owner(uuid)
  from public, anon;
grant execute on function create_wedding_invite(uuid), accept_wedding_invite(uuid), wedding_people(uuid), is_owner(uuid)
  to authenticated;
grant execute on function invite_info(uuid) to anon, authenticated;
