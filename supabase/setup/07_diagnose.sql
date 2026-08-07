-- ============================================================================
-- ReSALE — what's actually in the database?
-- Run this whole block in the SQL Editor. It tells you which half is missing.
-- ============================================================================

select 'items (active)'        as thing, count(*)::text as n from public.items where is_active
union all
select 'categories',            count(*)::text from public.categories
union all
select 'retailers',             count(*)::text from public.retailers
union all
select 'SRP captures',          count(*)::text from public.srp_prices
union all
select 'retailer_products',     count(*)::text from public.retailer_products
union all
select 'listings TOTAL',        count(*)::text from public.listings
union all
select 'listings matched',      count(*)::text from public.listings where item_id is not null
union all
select 'fake seed listings',    count(*)::text from public.listings where uid like 'seed:%'
union all
select 'truth table rows',      count(*)::text from public.v_truth_table
union all
select 'rows WITH a median',    count(*)::text from public.v_truth_table where resale_median is not null
union all
select 'scored listings',       count(*)::text from public.v_scored_listings;
