import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Search, Tag } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TierBadge } from "@/components/TierBadge";
import { useScoredListings } from "@/hooks/useData";
import { BudgetFilter } from "@/components/BudgetFilter";
import { QuickAddListing } from "@/components/QuickAddListing";
import { useBudget, listingPassesBudget } from "@/hooks/useBudget";
import { php, pct, relativeDate, cn } from "@/lib/utils";
import type { DealTier, ListingSource } from "@/types/database";

const TIERS: (DealTier | "all")[] = ["all", "STEAL", "DEAL", "FAIR", "SUSPICIOUS", "REVIEW", "THIN"];
const SOURCES: (ListingSource | "all")[] = ["all", "facebook", "carousell", "shopee", "lazada", "manual"];

export default function Deals() {
  const { data, isLoading } = useScoredListings({ limit: 400 });
  const [q, setQ] = useState("");
  const [tier, setTier] = useState<string>("all");
  const [source, setSource] = useState<string>("all");

  const budget = useBudget();

  const visible = useMemo(() => {
    let out = data ?? [];
    out = out.filter((l) => listingPassesBudget(l, budget));
    if (q.trim()) out = out.filter((l) => l.title.toLowerCase().includes(q.toLowerCase()));
    if (tier !== "all") out = out.filter((l) => l.tier === tier);
    if (source !== "all") out = out.filter((l) => l.source === source);
    return [...out].sort((a, b) => (b.under_market_php ?? -1e9) - (a.under_market_php ?? -1e9));
  }, [data, q, tier, source, budget]);

  return (
    <div>
      <PageHeader
        title="Live Deals"
        description="Every matched listing, scored against its item's resale median and brand-new SRP."
        action={<QuickAddListing />}
      />

      <BudgetFilter resultCount={visible.length} totalCount={data?.length} />

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search listings…" className="pl-10" />
        </div>
        <Select value={tier} onValueChange={setTier}>
          <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            {TIERS.map((t) => <SelectItem key={t} value={t}>{t === "all" ? "All verdicts" : t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={source} onValueChange={setSource}>
          <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            {SOURCES.map((s) => (
              <SelectItem key={s} value={s} className="capitalize">{s === "all" ? "All sources" : s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="No listings match"
          description="Loosen the filters, or send some listings in through the ingest endpoint."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((l) => (
            <Card key={l.id} className="flex flex-col transition-colors hover:border-white/20">
              <CardContent className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <TierBadge tier={l.tier} />
                  <span className="text-xs capitalize text-muted-foreground">{l.source}</span>
                </div>

                <a
                  href={l.url} target="_blank" rel="noreferrer noopener"
                  className="group text-sm font-medium leading-snug hover:text-lime"
                >
                  {l.title}
                  <ExternalLink className="ml-1 inline h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </a>
                <Link to={`/app/items/${l.slug}`} className="-mt-2 text-xs text-muted-foreground hover:text-foreground">
                  {l.brand} {l.model} · see the market
                </Link>

                <div className="mt-auto">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-2xl font-semibold tabular-nums">{php(l.price, "PM")}</span>
                    {l.under_market_php !== null && l.under_market_php > 0 && (
                      <span className="text-xs text-lime tabular-nums">
                        {php(l.under_market_php)} under median
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Median {php(l.resale_median)} · SRP {php(l.srp_reference)} ·{" "}
                    <span className={cn((l.under_srp_pct ?? 0) > 0.4 && "text-foreground")}>{pct(l.under_srp_pct, 0)} off retail</span>
                  </p>

                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                    <span>{l.location ?? "—"} · {relativeDate(l.posted_at ?? l.ingested_at)}</span>
                    <a href={l.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:text-lime">
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
