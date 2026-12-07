-- Photo on "something extra" eaten. Private bucket hf-photos, one folder per user (<user_id>/<file>).
alter table public.hf_log add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hf-photos', 'hf-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy hf_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'hf-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy hf_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hf-photos' and (storage.foldername(name))[1] = auth.uid()::text and public.hf_is_member());
create policy hf_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hf-photos' and (storage.foldername(name))[1] = auth.uid()::text);
