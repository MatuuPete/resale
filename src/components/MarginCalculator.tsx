import { useMemo, useState } from "react";
import { Bookmark, Check } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TierBadge } from "@/components/TierBadge";
import { adjustForCondition, computeMargin, scoreTier, CONDITION_LABEL } from "@/lib/pricing";
import { useSaveCandidate } from "@/hooks/useData";
import { php, pct, cn } from "@/lib/utils";
import type { ListingCondition, TruthRow } from "@/types/database";

/**
 * The "should I buy this one" screen. Takes an asking price and answers with a
 * peso figure rather than a vibe.
 */
export function MarginCalculator({ row }: { row: TruthRow }) {
  const suggestedBuy = row.resale_p25 ?? row.resale_median ?? 0;
  const [ask, setAsk] = useState<number>(suggestedBuy);
  const [condition, setCondition] = useState<ListingCondition>("used");
  const [feesPct, setFeesPct] = useState(5);
  const [logistics, setLogistics] = useState(300);
  const [saved, setSaved] = useState(false);

  const save = useSaveCandidate();

  const expectedSell = useMemo(
    () => (row.resale_median ? adjustForCondition(row.resale_median, condition) : 0),
    [row.resale_median, condition],
  );

  const margin = useMemo(
    () => computeMargin({ buyPrice: ask, sellPrice: expectedSell, feesPct: feesPct / 100, logisticsCost: logistics }),
    [ask, expectedSell, feesPct, logistics],
  );

  // Reconstruct enough of a comp set from the quartiles to run the same tier
  // logic the listings use, so the calculator and the table agree.
  const pseudoComps = useMemo(() => {
    if (!row.resale_median || row.comp_count < 1) return [];
    const { resale_min, resale_p25, resale_median, resale_p75, resale_max } = row;
    const shape = [resale_min, resale_p25, resale_median, resale_p75, resale_max]
      .filter((v): v is number => v !== null);
    const reps = Math.max(1, Math.ceil(row.comp_count / Math.max(1, shape.length)));
    return Array.from({ length: reps }).flatMap(() => shape);
  }, [row]);

  const verdict = scoreTier({
    price: ask,
    median: row.resale_median,
    comps: pseudoComps.length ? pseudoComps : new Array(row.comp_count).fill(row.resale_median ?? 0),
    minComps: row.min_comps,
    dealPct: row.deal_pct,
    stealPct: row.steal_pct,
  });

  const profitable = margin.net > 0;

  async function handleSave() {
    await save.mutateAsync({
      item_id: row.item_id,
      ask_price: ask,
      target_buy: Math.round(margin.breakEvenBuy * 0.9),
      expected_sell: expectedSell,
      fees_pct: feesPct / 100,
      logistics_cost: logistics,
      condition,
      status: "watching",
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>The deal you're looking at</CardTitle>
          <CardDescription>Change the numbers to match the actual listing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <Label htmlFor="ask">Asking price (₱)</Label>
            <Input
              id="ask" type="number" min={0} value={ask}
              onChange={(e) => setAsk(Number(e.target.value) || 0)}
              className="mt-1.5 font-display text-lg tabular-nums"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              25th percentile of the market is {php(row.resale_p25)} — a realistic target buy.
            </p>
          </div>

          <div>
            <Label>Condition</Label>
            <Select value={condition} onValueChange={(v) => setCondition(v as ListingCondition)}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(CONDITION_LABEL) as ListingCondition[]).map((c) => (
                  <SelectItem key={c} value={c}>{CONDITION_LABEL[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="fees">Fees (%)</Label>
              <Input id="fees" type="number" min={0} max={30} step={0.5} value={feesPct}
                     onChange={(e) => setFeesPct(Number(e.target.value) || 0)} className="mt-1.5 tabular-nums" />
            </div>
            <div>
              <Label htmlFor="log">Logistics (₱)</Label>
              <Input id="log" type="number" min={0} value={logistics}
                     onChange={(e) => setLogistics(Number(e.target.value) || 0)} className="mt-1.5 tabular-nums" />
            </div>
          </div>

          <Button onClick={handleSave} disabled={save.isPending} className="w-full gap-2">
            {saved ? <><Check className="h-4 w-4" /> Saved</> : <><Bookmark className="h-4 w-4" /> Save as candidate</>}
          </Button>
          {save.isError && (
            <p className="text-xs text-destructive">{(save.error as Error).message}</p>
          )}
        </CardContent>
      </Card>

      <Card className={cn(profitable ? "border-lime/25" : "border-border")}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>The answer</CardTitle>
            <TierBadge tier={verdict.tier} />
          </div>
          <CardDescription>{verdict.note}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Net profit per unit</p>
            <p className={cn("font-display text-4xl font-semibold tabular-nums", profitable ? "text-lime" : "text-muted-foreground")}>
              {php(margin.net)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {margin.roi !== null ? `${pct(margin.roi)} return on ${php(ask + logistics)} in` : "—"}
            </p>
          </div>

          <dl className="space-y-2.5 border-t border-border pt-5 text-sm">
            <LineItem label={`Sell at ${CONDITION_LABEL[condition].toLowerCase()} price`} value={php(expectedSell)} />
            <LineItem label="You pay the seller" value={`− ${php(ask)}`} />
            <LineItem label={`Platform fees (${feesPct}%)`} value={`− ${php(margin.fees)}`} />
            <LineItem label="Logistics" value={`− ${php(logistics)}`} />
            <div className="flex justify-between border-t border-border pt-2.5 font-medium">
              <dt>Net</dt>
              <dd className={cn("tabular-nums", profitable ? "text-lime" : "text-destructive")}>{php(margin.net)}</dd>
            </div>
          </dl>

          <div className="mt-6 rounded-xl bg-secondary/50 p-4 text-sm">
            <p className="text-muted-foreground">
              Break even at{" "}
              <span className="font-medium text-foreground tabular-nums">{php(margin.breakEvenBuy)}</span>.
              Pay more than that and you are working for free.
            </p>
            {row.srp_reference && (
              <p className="mt-2 text-xs text-muted-foreground">
                Brand new is {php(row.srp_reference)}. This buy is {pct((row.srp_reference - ask) / row.srp_reference)} below retail.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LineItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
