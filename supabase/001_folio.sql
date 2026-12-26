-- Folio: authenticated users own their entire library.
-- Run on the dedicated Folio project in Supabase SQL Editor.
begin;

create table if not exists public.folio_books (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id text not null,
  revision uuid not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, book_id),
  constraint folio_book_payload_identity check (jsonb_typeof(payload) = 'object' and payload->>'id' = book_id),
  constraint folio_book_id_length check (char_length(book_id) between 1 and 100),
  constraint folio_book_payload_size check (octet_length(payload::text) <= 10000000)
);
alter table public.folio_books enable row level security;
revoke all on public.folio_books from anon, authenticated;
grant select, insert, update on public.folio_books to authenticated;

drop policy if exists folio_books_select_own on public.folio_books;
create policy folio_books_select_own on public.folio_books
  for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists folio_books_insert_own on public.folio_books;
create policy folio_books_insert_own on public.folio_books
  for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists folio_books_update_own on public.folio_books;
create policy folio_books_update_own on public.folio_books
  for update to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Images are immutable, private, and stored under <user UUID>/<asset UUID>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('folio-media', 'folio-media', false, 15728640,
        array['image/webp','image/png','image/jpeg'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists folio_media_read_own on storage.objects;
create policy folio_media_read_own on storage.objects
  for select to authenticated using (
    bucket_id = 'folio-media' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists folio_media_write_own on storage.objects;
create policy folio_media_write_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'folio-media' and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
  );
commit;
