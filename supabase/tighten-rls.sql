-- Applied to the live project 2026-12-22 (migration gate_writes_on_member_key).
-- Kept here as the record; safe to re-run.
--
-- After this:
--   reads   - still open to the anon key (the studio's realtime sync needs them)
--   writes  - require the x-gh-key header; the app attaches it after fetching
--             it from /api/gate/token (gate-cookie holders only)
--   public  - the welcome form can still insert people; the RSVP page can
--             still insert and update guests
--
-- The member key lives in private.gh_secret (anon cannot read it) and must
-- match GREENHOUSE_GATE_KEY. Seed it once in the SQL editor:
--   insert into private.gh_secret (key) values ('<your GREENHOUSE_GATE_KEY>');
-- (Supabase refuses `alter database ... set` for custom settings, hence the table.)
--
-- The database linter warns that gh_member() is anon-executable SECURITY
-- DEFINER; that is intentional - RLS evaluates it as anon, and it only
-- returns whether the caller's own header matches.

create schema if not exists private;
create table if not exists private.gh_secret (key text primary key);
revoke all on schema private from anon, authenticated;
revoke all on private.gh_secret from anon, authenticated;

create or replace function public.gh_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (current_setting('request.headers', true)::json ->> 'x-gh-key')
      in (select key from private.gh_secret),
    false
  )
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'months','box_items','dinners','guests','people','ideas','projects',
    'todos','resources','agents','agent_runs','social_snapshots',
    'social_posts','experiments','digests'
  ] loop
    execute format('drop policy if exists founders_all on public.%I', t);
    execute format('drop policy if exists read_all on public.%I', t);
    execute format('drop policy if exists member_insert on public.%I', t);
    execute format('drop policy if exists member_update on public.%I', t);
    execute format('drop policy if exists member_delete on public.%I', t);
    execute format('create policy read_all on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy member_insert on public.%I for insert to anon, authenticated with check ((select public.gh_member()))', t);
    execute format('create policy member_update on public.%I for update to anon, authenticated using ((select public.gh_member())) with check ((select public.gh_member()))', t);
    execute format('create policy member_delete on public.%I for delete to anon, authenticated using ((select public.gh_member()))', t);
  end loop;
end $$;

drop policy if exists public_insert on public.people;
create policy public_insert on public.people
  for insert to anon, authenticated with check (true);

drop policy if exists public_insert on public.guests;
create policy public_insert on public.guests
  for insert to anon, authenticated with check (true);
drop policy if exists public_update on public.guests;
create policy public_update on public.guests
  for update to anon, authenticated using (true) with check (true);
