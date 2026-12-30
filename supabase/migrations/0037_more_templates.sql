-- Plantillas Premium nuevas: Mediterránea, Botánica y Playa.
-- invitation_premium_features ya trata como Premium todo lo que no sea Clásica o Minimalista.
alter table invitation_details
  drop constraint invitation_details_template_check,
  add constraint invitation_details_template_check
    check (template in ('clasica', 'minimalista', 'jardin', 'romantica', 'moderna', 'noche', 'hacienda', 'deco',
                        'mediterranea', 'botanica', 'playa'));
