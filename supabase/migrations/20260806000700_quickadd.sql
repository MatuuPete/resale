-- ============================================================================
-- ReSALE — let signed-in users record the real platform
--
-- The original policy only allowed inserting source = 'manual', which meant a
-- listing you copied off Carousell was filed as 'manual' and the per-source
-- comp counts were meaningless. Signed-in users are trusted contributors here,
-- so let them state where the listing actually came from.
-- ============================================================================

drop policy if exists "manual listings" on public.listings;
drop policy if exists "insert listings" on public.listings;

create policy "insert listings" on public.listings
  for insert to authenticated
  with check (auth.uid() is not null);

-- Correcting your own typo shouldn't need an admin.
drop policy if exists "update recent listings" on public.listings;
create policy "update recent listings" on public.listings
  for update to authenticated
  using (ingested_at > now() - interval '1 day')
  with check (true);
