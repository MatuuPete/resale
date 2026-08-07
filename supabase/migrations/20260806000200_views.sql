-- ============================================================================
-- ReSALE — the truth table
-- Brand-new SRP on one side, live resale market on the other, delta between.
-- ============================================================================

-- Latest SRP per (item, retailer). SRP rows are append-only history, so
-- "current" means the most recent capture, not the only row.
create or replace view public.v_latest_srp as
select distinct on (s.item_id, s.retailer_id)
  s.item_id,
  s.retailer_id,
  r.slug  as retailer_slug,
  r.name  as retailer_name,
  r.kind  as retailer_kind,
  r.weight as retailer_weight,
  s.price,
  s.in_stock,
  s.source_url,
  s.captured_at
from public.srp_prices s
join public.retailers r on r.id = s.retailer_id
order by s.item_id, s.retailer_id, s.captured_at desc;

-- One reference brand-new price per item.
-- Official/authorised stores are the anchor; a weighted mean keeps a single
-- rogue marketplace listing from dragging the reference price around.
create or replace view public.v_item_srp as
select
  item_id,
  min(price) filter (where in_stock)                        as srp_low,
  max(price)                                                as srp_high,
  round(sum(price * retailer_weight) / nullif(sum(retailer_weight), 0))::int as srp_reference,
  count(*)::int                                             as srp_sources,
  max(captured_at)                                          as srp_updated
from public.v_latest_srp
group by item_id;

-- Resale market, from listings seen in the last 45 days that carry a price
-- and sit inside the item's sanity band.
create or replace view public.v_item_resale as
with banded as (
  select
    l.item_id,
    l.price,
    l.source,
    l.condition
  from public.listings l
  join public.items i on i.id = l.item_id
  where l.price is not null
    and l.price > 0
    and not l.is_sold
    and coalesce(l.posted_at, l.ingested_at) > now() - interval '45 days'
    and (i.price_floor   is null or l.price >= i.price_floor)
    and (i.price_ceiling is null or l.price <= i.price_ceiling)
)
select
  item_id,
  count(*)::int                                                              as comp_count,
  min(price)                                                                 as resale_min,
  max(price)                                                                 as resale_max,
  percentile_cont(0.25) within group (order by price)::int                   as resale_p25,
  percentile_cont(0.50) within group (order by price)::int                   as resale_median,
  percentile_cont(0.75) within group (order by price)::int                   as resale_p75,
  count(*) filter (where source = 'facebook')::int                           as comps_facebook,
  count(*) filter (where source = 'carousell')::int                          as comps_carousell
from banded
group by item_id;

-- ---------------------------------------------------------------- THE TABLE
create or replace view public.v_truth_table as
select
  i.id                as item_id,
  i.slug,
  i.brand,
  i.model,
  i.variant,
  i.image_url,
  i.category_id,
  c.name              as category_name,
  i.min_comps,
  i.deal_pct,
  i.steal_pct,
  i.price_floor,
  i.price_ceiling,

  srp.srp_reference,
  srp.srp_low,
  srp.srp_high,
  srp.srp_sources,
  srp.srp_updated,

  rs.resale_median,
  rs.resale_p25,
  rs.resale_p75,
  rs.resale_min,
  rs.resale_max,
  coalesce(rs.comp_count, 0) as comp_count,
  coalesce(rs.comps_facebook, 0) as comps_facebook,
  coalesce(rs.comps_carousell, 0) as comps_carousell,

  -- how much the used market discounts this item off brand new
  (srp.srp_reference - rs.resale_median)                                as depreciation_php,
  case when srp.srp_reference > 0
       then round((srp.srp_reference - rs.resale_median)::numeric
                  / srp.srp_reference, 4)
  end                                                                   as depreciation_pct,

  -- the spread you can actually work in: buy at p25, sell at median
  (rs.resale_median - rs.resale_p25)                                    as spread_php,
  case when rs.resale_p25 > 0
       then round((rs.resale_median - rs.resale_p25)::numeric / rs.resale_p25, 4)
  end                                                                   as spread_pct,

  -- confidence: enough comps AND at least one brand-new anchor
  case
    when srp.srp_reference is null then 'no_srp'
    when coalesce(rs.comp_count, 0) < i.min_comps then 'thin'
    when coalesce(rs.comp_count, 0) < i.min_comps * 3 then 'ok'
    else 'strong'
  end                                                                   as confidence
from public.items i
left join public.categories c    on c.id = i.category_id
left join public.v_item_srp srp  on srp.item_id = i.id
left join public.v_item_resale rs on rs.item_id = i.id
where i.is_active;

-- Every live listing scored against its item's market + SRP.
create or replace view public.v_scored_listings as
select
  l.id,
  l.uid,
  l.source,
  l.title,
  l.url,
  l.price,
  l.condition,
  l.location,
  l.image_url,
  l.posted_at,
  l.ingested_at,
  l.is_sold,
  t.item_id,
  t.brand, t.model, t.variant, t.slug,
  t.srp_reference,
  t.resale_median,
  t.comp_count,
  t.confidence,

  (t.resale_median - l.price)                                            as under_market_php,
  case when t.resale_median > 0
       then round((t.resale_median - l.price)::numeric / t.resale_median, 4)
  end                                                                    as under_market_pct,
  (t.srp_reference - l.price)                                            as under_srp_php,
  case when t.srp_reference > 0
       then round((t.srp_reference - l.price)::numeric / t.srp_reference, 4)
  end                                                                    as under_srp_pct,

  case
    when l.price is null then 'REVIEW'::public.deal_tier
    when t.comp_count < t.min_comps then 'THIN'::public.deal_tier
    when t.resale_median is null then 'THIN'::public.deal_tier
    -- far below every comp: on PH marketplaces that is usually bait, a scam,
    -- or a parts unit rather than a genuine bargain. Flag, don't celebrate.
    when l.price < t.resale_median * 0.45 then 'SUSPICIOUS'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= t.steal_pct then 'STEAL'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= t.deal_pct  then 'DEAL'::public.deal_tier
    when (t.resale_median - l.price)::numeric / t.resale_median >= 0.05        then 'FAIR'::public.deal_tier
    else 'SKIP'::public.deal_tier
  end                                                                    as tier
from public.listings l
join public.v_truth_table t on t.item_id = l.item_id;
