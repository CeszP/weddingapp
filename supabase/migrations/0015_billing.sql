-- Cobro con Stripe.
-- Pareja independiente: pago único por boda que desbloquea lo premium (plantillas nuevas, y luego fotos).
-- Planner: suscripción mensual; sus bodas incluyen lo premium. Sin suscripción tiene 1 boda de cliente gratis.
-- Solo el servidor (funciones con la llave de servicio, vía el webhook de Stripe) escribe estas tablas.

create table billing_customers (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);
alter table billing_customers enable row level security; -- sin políticas: nadie lo lee desde el navegador

create table planner_subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_subscription_id text not null unique,
  status text not null, -- el de Stripe: active, trialing, past_due, canceled, unpaid, incomplete...
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table planner_subscriptions enable row level security;
create policy ps_sel on planner_subscriptions for select to authenticated using (user_id = auth.uid());

create table wedding_purchases (
  wedding_id uuid primary key references weddings on delete cascade,
  purchased_by uuid references auth.users on delete set null,
  stripe_session_id text not null unique,
  amount numeric(12, 2) not null,
  currency text not null,
  created_at timestamptz not null default now()
);
alter table wedding_purchases enable row level security;
create policy wp_sel on wedding_purchases for select to authenticated using (is_member(wedding_id));

-- past_due cuenta como activa: Stripe sigue reintentando el cobro unos días
create function has_active_subscription(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from planner_subscriptions
    where user_id = u and status in ('active', 'trialing', 'past_due')
  )
$$;

-- Premium: la pareja la pagó, o la organiza un planner
create function is_premium(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_purchases where wedding_id = w)
      or exists (select 1 from weddings where id = w and planner_id is not null)
$$;

-- ¿Puede este planner sumar otra boda de cliente?
create function can_add_client_wedding(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_active_subscription(u) or (select count(*) from weddings where planner_id = u) < 1
$$;

create function planner_quota() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'client_weddings', (select count(*) from weddings where planner_id = auth.uid()),
    'free_weddings', 1,
    'subscribed', has_active_subscription(auth.uid()),
    'can_add', can_add_client_wedding(auth.uid())
  )
$$;

-- Al crear la boda de un cliente, o al entrar como planner a una boda que ya existía
create function weddings_planner_quota() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.planner_id is not null
     and (tg_op = 'INSERT' or new.planner_id is distinct from old.planner_id)
     and not can_add_client_wedding(new.planner_id) then
    raise exception 'subscription_required';
  end if;
  return new;
end $$;
create trigger weddings_planner_quota before insert or update of planner_id on weddings
  for each row execute function weddings_planner_quota();

-- Las plantillas nuevas son premium (la Clásica es gratis). Una invitación ya guardada no cambia.
create function invitation_template_premium() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.template <> 'clasica'
     and (tg_op = 'INSERT' or new.template is distinct from old.template)
     and not is_premium(new.wedding_id) then
    raise exception 'premium_required';
  end if;
  return new;
end $$;
create trigger invitation_template_premium before insert or update of template on invitation_details
  for each row execute function invitation_template_premium();
