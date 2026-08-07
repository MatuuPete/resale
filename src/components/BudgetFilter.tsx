import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useBudget } from "@/hooks/useBudget";
import { php, cn } from "@/lib/utils";

/**
 * One control bar, shared by every page that lists things. Collapsed it's a
 * single button; expanded it's the three constraints plus the cost
 * assumptions the profit projection depends on.
 */
export function BudgetFilter({ resultCount, totalCount }: { resultCount?: number; totalCount?: number }) {
  const b = useBudget();

  const num = (v: string): number | null => {
    const n = Number(v.replace(/[^\d.]/g, ""));
    return v.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : Math.round(n);
  };

  const hidden = totalCount !== undefined && resultCount !== undefined
    ? totalCount - resultCount
    : null;

  return (
    <Card className={cn("mb-5", b.active && "border-lime/30")}>
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => b.set({ enabled: !b.enabled })}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              b.enabled
                ? "border-lime/40 bg-lime/10 text-lime"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Budget filter {b.enabled ? "on" : "off"}
          </button>

          {b.active && hidden !== null && hidden > 0 && (
            <span className="text-xs text-muted-foreground">
              {hidden} hidden · {resultCount} shown
            </span>
          )}

          {b.active && (
            <Button variant="ghost" size="sm" onClick={b.reset} className="ml-auto gap-1.5 text-muted-foreground">
              <X className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>

        {b.enabled && (
          <div className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <Label htmlFor="maxSpend">Max I'll pay</Label>
              <Input
                id="maxSpend" inputMode="numeric" placeholder="e.g. 25000"
                value={b.maxSpend ?? ""}
                onChange={(e) => b.set({ maxSpend: num(e.target.value) })}
                className="mt-1.5 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="minSpend">Min worth my time</Label>
              <Input
                id="minSpend" inputMode="numeric" placeholder="optional"
                value={b.minSpend ?? ""}
                onChange={(e) => b.set({ minSpend: num(e.target.value) })}
                className="mt-1.5 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="minProfit">Min net profit</Label>
              <Input
                id="minProfit" inputMode="numeric" placeholder="e.g. 2000"
                value={b.minProfit ?? ""}
                onChange={(e) => b.set({ minProfit: num(e.target.value) })}
                className="mt-1.5 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="bFees">Fees %</Label>
              <Input
                id="bFees" inputMode="decimal" value={(b.feesPct * 100).toFixed(1)}
                onChange={(e) => b.set({ feesPct: (Number(e.target.value) || 0) / 100 })}
                className="mt-1.5 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="bLog">Logistics ₱</Label>
              <Input
                id="bLog" inputMode="numeric" value={b.logisticsCost}
                onChange={(e) => b.set({ logisticsCost: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                className="mt-1.5 tabular-nums"
              />
            </div>
          </div>
        )}

        {b.enabled && b.minProfit !== null && (
          <p className="mt-3 text-xs text-muted-foreground">
            Profit assumes buying at the 25th percentile and selling at the median, minus{" "}
            {(b.feesPct * 100).toFixed(1)}% fees and {php(b.logisticsCost)} logistics. Items
            without enough comps stay visible — there's nothing to project yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
