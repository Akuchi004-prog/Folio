-- Optional small online status check for already-open shared books.
-- Run on the dedicated Folio Supabase project after 002_folio_sharing.sql.
-- This reports presence of a live token only; it never returns book contents,
-- passwords, owner data, or any other information about the notebook.
begin;
create or replace function public.check_folio_share(p_token text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.folio_shares s
    where p_token ~ '^[0-9a-f]{64}$' and s.token=p_token
      and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
  );
$$;
revoke all on function public.check_folio_share(text) from public,anon,authenticated;
grant execute on function public.check_folio_share(text) to anon,authenticated;
commit;
