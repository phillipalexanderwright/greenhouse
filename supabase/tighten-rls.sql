-- One-shot migration for the live project: replaces the wide-open founders_all
-- policies. Run once in the Supabase SQL editor (Dashboard > SQL Editor > paste > Run).
--
-- After this runs:
--   reads   - still open to the anon key (the studio's realtime sync needs them)
--   writes  - require the x-gh-key header; the app attaches it automatically
--             after fetching it from /api/gate/token (gate-cookie holders only)
--   public  - the welcome form can still insert people; the RSVP page can still
--             insert and update guests
--
-- Before running, set the key once (same value as GREENHOUSE_GATE_KEY; the
-- setting lives in the database, not in this file or the repo):
--
--   alter database postgres set app.gh_key = '<your GREENHOUSE_GATE_KEY>';
--
-- While app.gh_key is unset, gh_member() returns false and all writes are
-- refused, so run the alter database line first.

create or replace function public.gh_member() returns boolean
language sql stable
as $$
  select coalesce(
    (current_setting('request.headers', true)::json ->> 'x-gh-key')
      = current_setting('app.gh_key', true),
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
