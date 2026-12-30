-- Personalización de la invitación: tres plantillas nuevas, paleta, letra, portada, adornos,
-- orden de secciones, sobre animado, galería y hashtag.
-- design (todo opcional; vacío = lo que trae la plantilla):
--   { palette: 0.., color: '#rrggbb' | null, font: id | null, cover: id | null, monogram: bool,
--     divider: 'line' | 'none' | null, countdown: bool, order: [id...], envelope: bool }
alter table invitation_details
  drop constraint invitation_details_template_check,
  add constraint invitation_details_template_check
    check (template in ('clasica', 'minimalista', 'jardin', 'romantica', 'moderna', 'noche', 'hacienda', 'deco')),
  add column design jsonb not null default '{}',
  add column gallery jsonb not null default '[]',   -- rutas en invitation-covers, máx. 12
  add column hashtag text,
  add constraint invitation_details_gallery_check check (jsonb_typeof(gallery) = 'array' and jsonb_array_length(gallery) <= 12);

-- Lo Premium que usa una invitación. El cliente calcula lo mismo (src/lib/design.ts).
create function invitation_premium_features(p_template text, p_design jsonb, p_gallery jsonb) returns text[]
language sql immutable set search_path = public as $$
  select array_remove(array[
    case when p_template not in ('clasica', 'minimalista') then 'template:' || p_template end,
    case when coalesce(p_design->>'color', '') <> '' then 'color' end,
    case when p_design->>'font' in ('cormorant', 'vibes', 'playfair', 'montserrat') then 'font:' || (p_design->>'font') end,
    case when p_design->>'cover' = 'full' then 'cover:full' end,
    case when p_design->>'envelope' = 'true' then 'envelope' end,
    case when jsonb_array_length(coalesce(p_gallery, '[]')) > 0 then 'gallery' end
  ], null)
$$;

-- Sin Premium solo se puede guardar lo gratis, o lo Premium que ya estaba guardado
-- (p. ej. si el planner dejó la boda, la invitación no cambia).
drop trigger invitation_template_premium on invitation_details;
drop function invitation_template_premium();

create function invitation_premium() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (invitation_premium_features(new.template, new.design, new.gallery)
          <@ case when tg_op = 'UPDATE' then invitation_premium_features(old.template, old.design, old.gallery)
                  else '{}'::text[] end)
     and not is_premium(new.wedding_id) then
    raise exception 'premium_required';
  end if;
  return new;
end $$;
create trigger invitation_premium before insert or update of template, design, gallery on invitation_details
  for each row execute function invitation_premium();
