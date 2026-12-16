-- Al cambiar el link del día, las fotos ya subidas se quedan en la carpeta del link anterior.
-- La pareja y el planner deben poder borrarlas igual: se revisa por la foto, no por el link actual.

create function day_photo_member(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from wedding_photos where path = p and is_member(wedding_id))
$$;
revoke execute on function day_photo_member(text) from public;
grant execute on function day_photo_member(text) to authenticated;

drop policy wedding_photos_del_member on storage.objects;
create policy wedding_photos_del_member on storage.objects for delete to authenticated
  using (bucket_id = 'wedding-photos' and public.day_photo_member(name));
