-- Storage pide permiso de lectura (select) además del de borrar para quitar un archivo.
-- El bucket es público para ver las fotos por URL; estas políticas solo habilitan borrar por la API
-- en los mismos casos que ya se permitían.

create policy wedding_photos_sel_member on storage.objects for select to authenticated
  using (bucket_id = 'wedding-photos' and public.day_photo_member(name));
create policy wedding_photos_sel_removed on storage.objects for select to anon, authenticated
  using (bucket_id = 'wedding-photos' and public.day_photo_removed(name));
