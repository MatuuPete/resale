-- ============================================================================
-- ReSALE — grants
-- RLS decides which rows you see; grants decide whether you may look at all.
-- Views created after the project was provisioned don't pick up Supabase's
-- default privileges, so they are granted explicitly here.
-- ============================================================================

grant usage on schema public to anon, authenticated;

grant select on
  public.v_latest_srp,
  public.v_item_srp,
  public.v_item_resale,
  public.v_truth_table,
  public.v_scored_listings
to authenticated;

grant execute on function public.is_admin() to authenticated;

-- Anything added later inherits the same shape.
alter default privileges in schema public
  grant select on tables to authenticated;
