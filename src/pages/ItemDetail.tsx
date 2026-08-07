import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, ExternalLink, Store, TrendingDown, Sparkles, AlertTriangle,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TierBadge } from "@/components/TierBadge";
import { MarginCalculator } from "@/components/MarginCalculator";
import { useItemSrp, useScoredListings, useTruthRow } from "@/hooks/useData";
import { CONFIDENCE_META, edgeSummary } from "@/lib/pricing";
import { php, pct, relativeDate, cn } from "@/lib/utils";

export default function ItemDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { data: row, isLoading } = useTruthRow(slug);
  const { data: srp } = useItemSrp(row?.item_id);
  const { data: listings } = useScoredListings({ itemId: row?.item_id });
  const [tab, setTab] = useState("market");

  const histogram = useMemo(() => {
    const priced = (listings ?? []).filter((l) => l.price !== null).map((l) => l.price!);
    if (priced.length === 0) return [];
    const min = Math.min(...priced);
    const max = Math.max(...priced);
    const bins = 10;
    const width = Math.max(1, Math.ceil((max - min) / bins));
    const buckets = Array.from({ length: bins }, (_, i) => ({
      label: `₱${((min + i * width) / 1000).toFixed(0)}k`,
      floor: min + i * width,
      count: 0,
    }));
    for (const p of priced) {
      const idx = Math.min(bins - 1, Math.floor((p - min) / width));
      buckets[idx].count += 1;
    }
    return buckets;
  }, [listings]);

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>;
  if (!row) {
    return (
      <div className="py-20 text-center">
        <p className="text-muted-foreground">That item isn't in the catalog.</p>
        <Button asChild variant="link" className="mt-3"><Link to="/app/truth-table">Back to the truth table</Link></Button>
      </div>
    );
  }

  const edge = edgeSummary(row);
  const conf = CONFIDENCE_META[row.confidence];

  return (
    <div>
      <Link to="/app/truth-table" className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Truth Table
      </Link>

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            {row.brand} {row.model}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {row.variant && <Badge variant="secondary">{row.variant}</Badge>}
            {row.category_name && <Badge variant="muted">{row.category_name}</Badge>}
            <span className={cn("text-xs font-medium", conf.className)}>{conf.label} · {row.comp_count} comps</span>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ the comparison */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="border-white/10">
          <CardHeader className="pb-3">
            <CardDescription className="flex items-center gap-2"><Store className="h-3.5 w-3.5" /> Brand new</CardDescription>
            <CardTitle className="font-display text-3xl tabular-nums">{php(row.srp_reference)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {row.srp_sources
              ? <>Weighted across {row.srp_sources} retailer{row.srp_sources > 1 ? "s" : ""}, {php(row.srp_low)}–{php(row.srp_high)}</>
              : "No SRP captured yet — add one to unlock the comparison."}
          </CardContent>
        </Card>

        <Card className="border-white/10">
          <CardHeader className="pb-3">
            <CardDescription className="flex items-center gap-2"><TrendingDown className="h-3.5 w-3.5" /> Resale median</CardDescription>
            <CardTitle className="font-display text-3xl tabular-nums">{php(row.resale_median)}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {row.resale_p25 !== null
              ? <>Middle half sits between {php(row.resale_p25)} and {php(row.resale_p75)}</>
              : "Not enough priced listings yet."}
          </CardContent>
        </Card>

        <Card className="border-lime/25 bg-lime/[0.04]">
          <CardHeader className="pb-3">
            <CardDescription className="flex items-center gap-2 text-lime"><Sparkles className="h-3.5 w-3.5" /> Your edge</CardDescription>
            <CardTitle className="font-display text-3xl tabular-nums">
              {edge.net !== null && edge.net > 0 ? php(edge.net) : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">{edge.headline}</CardContent>
        </Card>
      </div>

      {row.confidence === "thin" && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="text-muted-foreground">
            Only {row.comp_count} of the {row.min_comps} comps this item needs. Treat the median as a
            rough guide until more listings come in — a handful of asking prices is not a market.
          </p>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="market">Market</TabsTrigger>
          <TabsTrigger value="srp">SRP by store</TabsTrigger>
          <TabsTrigger value="listings">Listings ({listings?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="calc">Margin calculator</TabsTrigger>
        </TabsList>

        {/* -------------------------------------------------- market */}
        <TabsContent value="market">
          <Card>
            <CardHeader>
              <CardTitle>Where the asking prices cluster</CardTitle>
              <CardDescription>
                Priced, unsold listings from the last 45 days, inside this item's sanity band.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {histogram.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">No priced listings yet.</p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={histogram} margin={{ top: 8, right: 8, bottom: 8, left: -18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: "hsl(var(--secondary))" }}
                        contentStyle={{
                          background: "hsl(var(--popover))",
                          border: "1px solid hsl(var(--border))",
                          borderRadius: 12,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="count" fill="#c8f560" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-6 sm:grid-cols-4">
                <Stat label="Cheapest" value={php(row.resale_min)} />
                <Stat label="25th pct" value={php(row.resale_p25)} />
                <Stat label="75th pct" value={php(row.resale_p75)} />
                <Stat label="Dearest" value={php(row.resale_max)} />
                <Stat label="Depreciation" value={pct(row.depreciation_pct)} />
                <Stat label="Facebook comps" value={String(row.comps_facebook)} />
                <Stat label="Carousell comps" value={String(row.comps_carousell)} />
                <Stat label="SRP updated" value={relativeDate(row.srp_updated)} />
              </dl>
            </CardContent>
          </Card>
        </TabsContent>

        {/* -------------------------------------------------- srp */}
        <TabsContent value="srp">
          <Card>
            <CardHeader>
              <CardTitle>Brand-new price by retailer</CardTitle>
              <CardDescription>
                Weight decides how much each store moves the reference price. Official stores
                anchor it; marketplace sellers only nudge it.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {!srp || srp.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-muted-foreground">
                  No SRP captures yet. Add them from the SRP Manager.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Retailer</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Weight</TableHead>
                      <TableHead className="text-right">Captured</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {srp.map((s) => (
                      <TableRow key={s.retailer_id}>
                        <TableCell className="font-medium">{s.retailer_name}</TableCell>
                        <TableCell><Badge variant="muted" className="capitalize">{s.retailer_kind}</Badge></TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{php(s.price)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{s.retailer_weight.toFixed(2)}</TableCell>
                        <TableCell className="text-right text-muted-foreground">{relativeDate(s.captured_at)}</TableCell>
                        <TableCell className="text-right">
                          {s.source_url && (
                            <a href={s.source_url} target="_blank" rel="noreferrer noopener" className="text-muted-foreground hover:text-lime">
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* -------------------------------------------------- listings */}
        <TabsContent value="listings">
          <Card>
            <CardContent className="px-0 pt-6">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Listing</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">vs median</TableHead>
                    <TableHead className="text-right">vs SRP</TableHead>
                    <TableHead>Verdict</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(listings ?? []).map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="max-w-[280px]">
                        <p className="truncate text-sm">{l.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {l.location ?? "—"} · {relativeDate(l.posted_at ?? l.ingested_at)}
                        </p>
                      </TableCell>
                      <TableCell className="capitalize text-muted-foreground">{l.source}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{php(l.price, "PM")}</TableCell>
                      <TableCell className={cn("text-right tabular-nums", (l.under_market_pct ?? 0) > 0 ? "text-lime" : "text-muted-foreground")}>
                        {pct(l.under_market_pct)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{pct(l.under_srp_pct)}</TableCell>
                      <TableCell><TierBadge tier={l.tier} /></TableCell>
                      <TableCell className="text-right">
                        <a href={l.url} target="_blank" rel="noreferrer noopener" className="text-muted-foreground hover:text-lime">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                  {(listings ?? []).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                        No listings matched to this item yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* -------------------------------------------------- calculator */}
        <TabsContent value="calc">
          <MarginCalculator row={row} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium tabular-nums">{value}</dd>
    </div>
  );
}
