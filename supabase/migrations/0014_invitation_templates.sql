-- Plantillas de invitación: la pareja elige un diseño terminado (no un lienzo libre).
-- get_invitation ya devuelve todo invitation_details, así que la plantilla llega sola a /i/:token.
alter table invitation_details
  add column template text not null default 'clasica'
  check (template in ('clasica', 'jardin', 'romantica', 'moderna', 'noche'));
