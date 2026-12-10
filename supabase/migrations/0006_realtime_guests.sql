-- Avisar en vivo a la pantalla de invitados cuando una familia confirma.
-- Realtime respeta RLS: cada quien solo recibe cambios de sus bodas.
alter publication supabase_realtime add table public.guest_groups;
