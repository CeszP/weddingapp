-- Las políticas de documentos convertían la 2a carpeta a uuid (id del gasto). Con la carpeta
-- "abonos" esa conversión truena y bloquea la subida del comprobante: solo se convierte si es un uuid.
create or replace function public.doc_item_id(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when (storage.foldername(p_name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(p_name))[2])::uuid end
$$;

drop policy docs_sel on storage.objects;
drop policy docs_ins on storage.objects;
drop policy docs_del on storage.objects;
create policy docs_sel on storage.objects for select to authenticated
  using (bucket_id = 'documents' and item_access(public.doc_item_id(name)) is not null);
create policy docs_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and item_access(public.doc_item_id(name)) = 'edit');
create policy docs_del on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and item_access(public.doc_item_id(name)) = 'edit');
