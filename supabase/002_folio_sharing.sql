-- Folio read-only sharing. Run only on the dedicated Folio Supabase project.
-- A share is an explicit, immutable snapshot of the selected pages and media.
-- Nothing grants anonymous access to folio_books or the private media bucket.
begin;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.folio_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null check (char_length(book_id) between 1 and 100),
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null check (octet_length(snapshot::text) <= 8388608),
  password_hash text,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  failed_attempts integer not null default 0,
  locked_until timestamptz
);
alter table public.folio_shares enable row level security;
revoke all on public.folio_shares from public, anon, authenticated;
create index if not exists folio_shares_owner_book_idx on public.folio_shares(owner_id, book_id);

create or replace function public.create_folio_share(
  p_book_id text, p_snapshot jsonb, p_password text default '',
  p_expires_at timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid(); result public.folio_shares%rowtype;
begin
  if uid is null then raise exception 'Sign in to share a book'; end if;
  if p_book_id is null or char_length(p_book_id) not between 1 and 100
     or p_snapshot is null or jsonb_typeof(p_snapshot) is distinct from 'object'
     or jsonb_typeof(p_snapshot->'book') is distinct from 'object'
     or jsonb_typeof(p_snapshot->'book'->'pages') is distinct from 'array'
     or jsonb_typeof(p_snapshot->'images') is distinct from 'object'
     or jsonb_typeof(p_snapshot->'pageNumbers') is distinct from 'array'
     or octet_length(p_snapshot::text) > 8388608
  then raise exception 'Invalid share or share larger than 8 MB'; end if;
  if jsonb_array_length(p_snapshot->'book'->'pages') not between 1 and 500
     or jsonb_array_length(p_snapshot->'pageNumbers') <> jsonb_array_length(p_snapshot->'book'->'pages')
  then raise exception 'Invalid page selection'; end if;
  if p_password is null or (p_password <> '' and octet_length(p_password) not between 8 and 72)
  then raise exception 'Link password must be 8 to 72 bytes'; end if;
  if p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '365 days')
  then raise exception 'Choose a valid expiry'; end if;
  insert into public.folio_shares(owner_id,book_id,token,snapshot,password_hash,expires_at)
  values (uid,p_book_id,encode(extensions.gen_random_bytes(32),'hex'),p_snapshot,
          case when p_password <> '' then extensions.crypt(p_password,extensions.gen_salt('bf',10)) end,
          p_expires_at)
  returning * into result;
  return jsonb_build_object('id',result.id,'token',result.token,'created_at',result.created_at,
    'expires_at',result.expires_at,'protected',result.password_hash is not null,
    'pages',jsonb_array_length(result.snapshot->'book'->'pages'));
end $$;

create or replace function public.list_folio_shares(p_book_id text) returns jsonb
language sql security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',s.id,'token',s.token,'created_at',s.created_at,'expires_at',s.expires_at,
    'revoked_at',s.revoked_at,'protected',s.password_hash is not null,
    'pages',jsonb_array_length(s.snapshot->'book'->'pages')
  ) order by s.created_at desc),'[]'::jsonb)
  from public.folio_shares s
  where auth.uid() is not null and s.owner_id = auth.uid() and s.book_id = p_book_id;
$$;

create or replace function public.revoke_folio_share(p_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in'; end if;
  update public.folio_shares set revoked_at=now()
  where id=p_id and owner_id=auth.uid() and revoked_at is null;
  return found;
end $$;

create or replace function public.read_folio_share(p_token text,p_password text default '') returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare s public.folio_shares%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or p_password is null or octet_length(p_password)>72
    then return jsonb_build_object('status','unavailable'); end if;
  select * into s from public.folio_shares
  where token=p_token and revoked_at is null and (expires_at is null or expires_at>now())
  for update;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if s.password_hash is not null then
    if s.locked_until is not null and s.locked_until > now() then
      return jsonb_build_object('status','locked');
    end if;
    if p_password = '' then return jsonb_build_object('status','password_required'); end if;
    if extensions.crypt(p_password,s.password_hash) is distinct from s.password_hash then
      update public.folio_shares
      set failed_attempts=case when s.failed_attempts>=9 then 0 else s.failed_attempts+1 end,
          locked_until=case when s.failed_attempts>=9 then now()+interval '5 minutes' else null end
      where id=s.id;
      return jsonb_build_object('status','wrong_password');
    end if;
    if s.failed_attempts<>0 or s.locked_until is not null then
      update public.folio_shares set failed_attempts=0,locked_until=null where id=s.id;
    end if;
  end if;
  return jsonb_build_object('status','ok','snapshot',s.snapshot,'expires_at',s.expires_at);
end $$;

revoke all on function public.create_folio_share(text,jsonb,text,timestamptz) from public,anon,authenticated;
revoke all on function public.list_folio_shares(text) from public,anon,authenticated;
revoke all on function public.revoke_folio_share(uuid) from public,anon,authenticated;
revoke all on function public.read_folio_share(text,text) from public,anon,authenticated;
grant execute on function public.create_folio_share(text,jsonb,text,timestamptz) to authenticated;
grant execute on function public.list_folio_shares(text) to authenticated;
grant execute on function public.revoke_folio_share(uuid) to authenticated;
grant execute on function public.read_folio_share(text,text) to anon,authenticated;
commit;
