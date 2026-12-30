-- Adornos Premium para el separador entre secciones (design.divider = hojas, olivo, flor, corazon,
-- anillos, lazo, estrellas, rombo u olas). 'line' y 'none' siguen gratis.
create or replace function invitation_premium_features(p_template text, p_design jsonb, p_gallery jsonb) returns text[]
language sql immutable set search_path = public as $$
  select array_remove(array[
    case when p_template not in ('clasica', 'minimalista') then 'template:' || p_template end,
    case when coalesce(p_design->>'color', '') <> '' then 'color' end,
    case when p_design->>'font' in ('cormorant', 'vibes', 'playfair', 'montserrat') then 'font:' || (p_design->>'font') end,
    case when p_design->>'cover' = 'full' then 'cover:full' end,
    case when p_design->>'envelope' = 'true' then 'envelope' end,
    case when jsonb_array_length(coalesce(p_gallery, '[]')) > 0 then 'gallery' end,
    case when p_design->>'monogram' in ('wreath', 'seal', 'custom') then 'monogram:' || (p_design->>'monogram') end,
    case when p_design->>'divider' in ('hojas', 'olivo', 'flor', 'corazon', 'anillos', 'lazo', 'estrellas', 'rombo', 'olas')
         then 'divider:' || (p_design->>'divider') end
  ], null)
$$;
