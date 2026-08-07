-- ============================================================================
-- ReSALE — row level security
-- Reference data (items, SRP, listings) is shared and readable by any signed-in
-- user; only admins may change it. Candidates are private to their owner.
-- ============================================================================

alter table public.profiles    enable row level security;
alter table public.categories  enable row level security;
alter table public.retailers   enable row level security;
alter table public.items       enable row level security;
alter table public.srp_prices  enable row level security;
alter table public.listings    enable row level security;
alter table public.candidates  enable row level security;
alter table public.ingest_keys enable row level security;

-- ---------------------------------------------------------------- profiles
create policy "read own profile"   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------- reference data
create policy "read categories" on public.categories for select to authenticated using (true);
create policy "admin categories" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "read retailers" on public.retailers for select to authenticated using (true);
create policy "admin retailers" on public.retailers for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "read items" on public.items for select to authenticated using (true);
create policy "insert items" on public.items for insert to authenticated with check (auth.uid() is not null);
create policy "update own or admin items" on public.items for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
create policy "delete admin items" on public.items for delete to authenticated using (public.is_admin());

-- SRP is the shared source of truth: anyone signed in can contribute a capture,
-- nobody can quietly rewrite someone else's.
create policy "read srp"   on public.srp_prices for select to authenticated using (true);
create policy "insert srp" on public.srp_prices for insert to authenticated with check (auth.uid() is not null);
create policy "update own srp" on public.srp_prices for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
create policy "delete own srp" on public.srp_prices for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- Listings are written by the ingest Edge Function (service role, bypasses RLS).
create policy "read listings" on public.listings for select to authenticated using (true);
create policy "manual listings" on public.listings for insert to authenticated with check (source = 'manual');
create policy "admin listings" on public.listings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete listings" on public.listings for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------- candidates
create policy "own candidates" on public.candidates for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------- ingest keys
create policy "admin ingest keys" on public.ingest_keys for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Views inherit the RLS of their base tables because they run as the invoker.
alter view public.v_latest_srp       set (security_invoker = on);
alter view public.v_item_srp         set (security_invoker = on);
alter view public.v_item_resale      set (security_invoker = on);
alter view public.v_truth_table      set (security_invoker = on);
alter view public.v_scored_listings  set (security_invoker = on);
