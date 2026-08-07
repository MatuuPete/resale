import { Link } from "react-router-dom";
import { Boxes, ExternalLink, Flame, Store, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TierBadge } from "@/components/TierBadge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCandidates, useScoredListings, useTruthTable } from "@/hooks/useData";
import { BudgetFilter } from "@/components/BudgetFilter";
import { QuickAddListing } from "@/components/QuickAddListing";
import { useBudget, listingPassesBudget } from "@/hooks/useBudget";
import { computeMargin } from "@/lib/pricing";
import { php, pct, relativeDate, cn } from "@/lib/utils";

export default function Dashboard() {
  const { data: rows, isLoading } = useTruthTable();
  const { data: listings } = useScoredListings({ limit: 300 });
  const { data: candidates } = useCandidates();

  const budget = useBudget();

  const hot = (listings ?? [])
    .filter((l) => listingPassesBudget(l, budget))
    .filter((l) => l.tier === "STEAL" || l.tier === "DEAL")
    .sort((a, b) => (b.under_market_php ?? 0) - (a.under_market_php ?? 0))
    .slice(0, 8);

  const tracked = rows?.length ?? 0;
  const withSrp = (rows ?? []).filter((r) => r.srp_reference !== null).length;
  const openPositions = (candidates ?? []).filter((c) =>
    ["watching", "contacted", "negotiating"].includes(c.status));

  const potential = openPositions.reduce((sum, c) => {
    if (!c.expected_sell) return sum;
    return sum + computeMargin({
      buyPrice: c.target_buy ?? c.ask_price,
      sellPrice: c.expected_sell,
      feesPct: c.fees_pct,
      logisticsCost: c.logistics_cost,
    }).net;
  }, 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="What the market looks like right now, and what you have money riding on."
        action={<QuickAddListing />}
      />

      <BudgetFilter />

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metric icon={Boxes} label="Items tracked" value={isLoading ? null : String(tracked)} sub={`${withSrp} with an SRP anchor`} />
        <Metric icon={Flame} label="Live deals" value={String(hot.length)} sub="Under market right now" accent />
        <Metric icon={Wallet} label="Open candidates" value={String(openPositions.length)} sub="Watching, contacted or negotiating" />
        <Metric icon={Store} label="Potential net" value={php(potential)} sub="If every open candidate lands" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Biggest gaps right now</CardTitle>
          <CardDescription>Listings sitting furthest below their item's resale median.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {isLoading ? (
            <div className="space-y-2 px-6">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : hot.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium">No listings yet</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                {tracked > 0
                  ? `${tracked} items are tracked and ${withSrp} have a brand-new price, but nothing can be scored until there are resale listings to compare against. Add a few from Carousell or Marketplace — six on one item is enough for a median.`
                  : "No items tracked yet either. Run the setup SQL first."}
              </p>
              <div className="mt-6 flex justify-center"><QuickAddListing /></div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Asking</TableHead>
                  <TableHead className="text-right">Median</TableHead>
                  <TableHead className="text-right">Gap</TableHead>
                  <TableHead>Verdict</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {hot.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="max-w-[260px]">
                      <a
                        href={l.url} target="_blank" rel="noreferrer noopener"
                        className="group flex items-center gap-1 truncate text-sm hover:text-lime"
                      >
                        <span className="truncate">{l.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </a>
                      <p className="text-xs text-muted-foreground">
                        <Link to={`/app/items/${l.slug}`} className="hover:text-foreground">
                          {l.brand} {l.model}
                        </Link>
                        {" · "}{l.location ?? "—"} · {relativeDate(l.posted_at ?? l.ingested_at)}
                      </p>
                    </TableCell>
                    <TableCell className="capitalize text-muted-foreground">{l.source}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{php(l.price, "PM")}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{php(l.resale_median)}</TableCell>
                    <TableCell className="text-right tabular-nums text-lime">
                      {php(l.under_market_php)} <span className="text-xs opacity-70">({pct(l.under_market_pct, 0)})</span>
                    </TableCell>
                    <TableCell><TierBadge tier={l.tier} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({
  icon: Icon, label, value, sub, accent,
}: {
  icon: typeof Boxes; label: string; value: string | null; sub: string; accent?: boolean;
}) {
  return (
    <Card className={cn(accent && "border-lime/25 bg-lime/[0.03]")}>
      <CardHeader className="pb-2">
        <CardDescription className="flex items-center gap-2">
          <Icon className={cn("h-3.5 w-3.5", accent && "text-lime")} /> {label}
        </CardDescription>
        {value === null
          ? <Skeleton className="h-9 w-20" />
          : <CardTitle className="font-display text-3xl tabular-nums">{value}</CardTitle>}
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>
    </Card>
  );
}
